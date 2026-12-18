/**
 * One HTTP exchange with INPI: exactly one call of `host.fetch`. The INPI
 * clients never retry and never sleep; a 429 or a 503 comes back as data,
 * with INPI's `Retry-After`. The host decides every retry (the gateway of the
 * app, ADR 0043 decision 4). A host may refuse an exchange before any byte
 * leaves by throwing {@link InpiHostRefusal} from `fetch`.
 */
import { throwIfClientGone, withClientAbort } from '../client-abort.js';
import { ClientGoneError } from '../errors.js';
import type { ConnectorHost } from '../host.js';
import type { InpiExchangeFailure, InpiRetryAfter } from './types.js';

/** One exchange, its body included. */
export const INPI_EXCHANGE_TIMEOUT_MS = 30_000;

/** Thrown by a host's `fetch` to refuse an exchange before it is sent (no reservation, a pause, a lost lease). */
export class InpiHostRefusal extends Error {
	override readonly name = 'InpiHostRefusal';
}

export interface InpiRequest {
	readonly url: string;
	readonly method: 'GET' | 'POST';
	readonly headers: Readonly<Record<string, string>>;
	readonly body?: string;
}

export type InpiAnswer = { readonly ok: true; readonly response: Response; readonly body: string } | { readonly ok: false; readonly error: InpiExchangeFailure };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = MONTHS.join('|');
/** The three forms of an HTTP-date (RFC 9110 §5.6.7). They are case-sensitive. */
const IMF_FIXDATE = new RegExp(`^(${DAYS.join('|')}), (\\d{2}) (${MONTH}) (\\d{4,}) (\\d{2}):(\\d{2}):(\\d{2}) GMT$`);
const RFC_850 = new RegExp(`^(${LONG_DAYS.join('|')}), (\\d{2})-(${MONTH})-(\\d{2}) (\\d{2}):(\\d{2}):(\\d{2}) GMT$`);
const ASCTIME = new RegExp(`^(${DAYS.join('|')}) (${MONTH}) ([ \\d]\\d) (\\d{2}):(\\d{2}):(\\d{2}) (\\d{4,})$`);

/** The instant of an HTTP-date, or null when it is not one: a wrong day of the week, no such day or time. */
function readHttpDate(value: string, now: number): number | null {
	let weekday: number, day: number, month: number, year: number, hour: number, minute: number, second: number;
	let match = IMF_FIXDATE.exec(value);
	if (match) {
		weekday = DAYS.indexOf(match[1]!);
		[day, month, year] = [Number(match[2]), MONTHS.indexOf(match[3]!), Number(match[4])];
		[hour, minute, second] = [Number(match[5]), Number(match[6]), Number(match[7])];
	} else if ((match = RFC_850.exec(value))) {
		weekday = LONG_DAYS.indexOf(match[1]!);
		[day, month] = [Number(match[2]), MONTHS.indexOf(match[3]!)];
		// A two-digit year more than 50 years ahead is the most recent past year with those digits (RFC 9110 §5.6.7).
		const thisYear = new Date(now).getUTCFullYear();
		year = Math.floor(thisYear / 100) * 100 + Number(match[4]);
		if (year > thisYear + 50) year -= 100;
		[hour, minute, second] = [Number(match[5]), Number(match[6]), Number(match[7])];
	} else if ((match = ASCTIME.exec(value))) {
		weekday = DAYS.indexOf(match[1]!);
		[month, day] = [MONTHS.indexOf(match[2]!), Number(match[3]!.trim())];
		[hour, minute, second] = [Number(match[4]), Number(match[5]), Number(match[6])];
		year = Number(match[7]);
	} else {
		return null;
	}
	// An hour of 24 or more moves to the next day, which the check of the day of the week refuses.
	if (minute > 59 || second > 60) return null;
	// The day is checked without the seconds, so that a leap second (60) cannot hide a wrong day.
	// A day that the month does not have (00, 31 Feb, 32) moves the date to another month; a date
	// beyond the range of Date has no month (NaN). The check of the month refuses all of them.
	const at = new Date(0);
	at.setUTCFullYear(year, month, day);
	at.setUTCHours(hour, minute, 0, 0);
	if (at.getUTCMonth() !== month || at.getUTCDay() !== weekday) return null;
	return at.getTime() + second * 1000;
}

/**
 * INPI's `Retry-After`: seconds, or an HTTP-date in any of its three forms.
 * A value that is present but cannot be read, or that is too large to
 * represent, is `unrepresentable`, so that the pause it asks for is never
 * dropped or shortened. Only an absent header gives undefined.
 */
export function readRetryAfter(headers: Headers, now: number): InpiRetryAfter | undefined {
	const value = headers.get('retry-after');
	if (value === null) return undefined;
	if (/^\d+$/.test(value)) {
		const seconds = Number(value);
		return Number.isSafeInteger(seconds) ? seconds : 'unrepresentable';
	}
	const at = readHttpDate(value, now);
	if (at === null) return 'unrepresentable';
	const seconds = Math.max(0, Math.ceil((at - now) / 1000));
	return Number.isSafeInteger(seconds) ? seconds : 'unrepresentable';
}

/** What a 401 means at each step: the first call of the sign-in, the login, or an API call. */
export type InpiRefusal = 'sign_in_not_started' | 'unauthorized' | 'session_refused';

const REFUSAL_MESSAGES: Readonly<Record<InpiRefusal, string>> = {
	sign_in_not_started: 'INPI gave no usable XSRF-TOKEN cookie: the sign-in did not start.',
	unauthorized: 'INPI refused the account the login sent.',
	session_refused: 'INPI no longer accepts the session.',
};

/** The failure of one refusal, with INPI's status. The message is fixed text: one per refusal. */
export function refusalFailure(refusal: InpiRefusal, status: number): InpiExchangeFailure {
	return { kind: refusal, status, message: REFUSAL_MESSAGES[refusal] };
}

/**
 * The failure an HTTP status means, or null for a success (2xx). The message
 * is fixed text; the status is in `status`. Each caller says what a 401 means
 * at its step (`refusal`): there is no default.
 */
export function failureOfStatus(response: Response, now: number, refusal: InpiRefusal): InpiExchangeFailure | null {
	const { status } = response;
	if (status >= 200 && status < 300) return null;
	const retryAfterSeconds = status === 429 || status === 503 ? readRetryAfter(response.headers, now) : undefined;
	const withWait = retryAfterSeconds === undefined ? {} : { retryAfterSeconds };
	if (status === 400) return { kind: 'bad_request', status, message: 'INPI refused the request.' };
	if (status === 401) return refusalFailure(refusal, status);
	if (status === 403) return { kind: 'forbidden', status, message: 'INPI refused the access.' };
	if (status === 404) return { kind: 'not_found', status, message: 'INPI has no such record.' };
	if (status === 429) return { kind: 'rate_limited', status, message: 'INPI refused the call: too many calls.', ...withWait };
	if (status === 503) return { kind: 'unavailable', status, message: 'INPI is not available.', ...withWait };
	if (status >= 500) return { kind: 'server_error', status, message: 'INPI failed.' };
	return { kind: 'unexpected_status', status, message: 'INPI answered with an unexpected status.' };
}

/** Send one request and read its body: one call of `host.fetch`, never more. */
export async function exchange(host: ConnectorHost, request: InpiRequest, timeoutMs = INPI_EXCHANGE_TIMEOUT_MS): Promise<InpiAnswer> {
	throwIfClientGone(host);
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await host.fetch(request.url, {
			method: request.method,
			headers: request.headers,
			body: request.body,
			redirect: 'manual',
			signal: withClientAbort(host, controller.signal),
		});
		const body = await response.text();
		return { ok: true, response, body };
	} catch (error) {
		if (error instanceof ClientGoneError) throw error;
		throwIfClientGone(host);
		if (error instanceof InpiHostRefusal) return { ok: false, error: { kind: 'refused_by_host', message: 'The host refused the exchange; nothing was sent.' } };
		if (controller.signal.aborted) return { ok: false, error: { kind: 'timeout', message: `INPI did not answer in ${timeoutMs / 1000} seconds.` } };
		return { ok: false, error: { kind: 'network', message: 'INPI is not reachable.' } };
	} finally {
		clearTimeout(timer);
	}
}
