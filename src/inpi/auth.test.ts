import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeHost, hostCredentials, type FakeHost } from '../__tests__/fake-host.js';
import { createInpiApiClient, createInpiAuthClient, createInpiSession, createSyntheticIdentity } from './index.js';

const AUTHENTICATE = 'https://api-gateway.inpi.fr/services/uaa/api/authenticate';
const LOGIN = 'https://api-gateway.inpi.fr/auth/login';
// Invented test values: not real keys.
const USERNAME = 'cabinet@example.test';
const PASSWORD = 'not-a-real-password-7x';

type Answer = (url: string, init: RequestInit) => Response | Promise<Response>;

function hostAnswering(...answers: Answer[]): { host: FakeHost; fetch: ReturnType<typeof vi.fn> } {
	const fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
		const answer = answers[fetch.mock.calls.length - 1];
		if (!answer) throw new Error(`unexpected exchange ${fetch.mock.calls.length}`);
		return answer(String(input), init ?? {});
	});
	const host = createFakeHost({ fetch, credentials: { inpi: hostCredentials<'inpi'>({ username: USERNAME, password: PASSWORD }) } });
	return { host, fetch };
}

const xsrfAnswer: Answer = () => new Response('', { status: 401, headers: [['set-cookie', 'XSRF-TOKEN=xsrf-1; Path=/']] });
const loginAnswer: Answer = () =>
	new Response('', {
		status: 200,
		headers: [
			['set-cookie', 'access_token=access-1; Path=/; HttpOnly; Secure'],
			['set-cookie', 'refresh_token=refresh-1; Path=/; HttpOnly; Secure'],
		],
	});

function headersOf(init: RequestInit): Record<string, string> {
	const headers: Record<string, string> = {};
	new Headers(init.headers).forEach((value, name) => {
		headers[name] = value;
	});
	return headers;
}

/** An answer that never comes: the exchange ends only when its time limit aborts it. */
const hanging: Answer = (_url, init) =>
	new Promise<Response>((_resolve, reject) => {
		init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
	});

afterEach(() => {
	vi.useRealTimers();
});

describe('the INPI authentication client', () => {
	it('signs in with exactly two exchanges: the XSRF cookie, then the login', async () => {
		const { host, fetch } = hostAnswering(xsrfAnswer, loginAnswer);
		const session = createInpiSession();
		expect(await createInpiAuthClient(host, session).signIn()).toEqual({ ok: true, data: { signedIn: true } });
		expect(fetch).toHaveBeenCalledTimes(2);

		const [firstUrl, firstInit] = fetch.mock.calls[0]!;
		expect(String(firstUrl)).toBe(AUTHENTICATE);
		expect((firstInit as RequestInit).method).toBe('GET');

		const [secondUrl, secondInit] = fetch.mock.calls[1]!;
		expect(String(secondUrl)).toBe(LOGIN);
		const init = secondInit as RequestInit;
		expect(init.method).toBe('POST');
		const headers = headersOf(init);
		expect(headers['x-xsrf-token']).toBe('xsrf-1');
		expect(headers['cookie']).toBe('XSRF-TOKEN=xsrf-1');
		expect(headers['content-type']).toBe('application/json');
		expect(JSON.parse(String(init.body))).toEqual({ username: USERNAME, password: PASSWORD, rememberMe: true });
		expect(session.hasSession()).toBe(true);
	});

	it('sends no request without an INPI account', async () => {
		const host = createFakeHost();
		expect(await createInpiAuthClient(host, createInpiSession()).signIn()).toMatchObject({ ok: false, error: { kind: 'not_configured' } });
		expect(host.fetch).not.toHaveBeenCalled();
	});

	it('replaces each cookie by the one of a later answer, in order', async () => {
		const { host, fetch } = hostAnswering(xsrfAnswer, () =>
			new Response('', {
				status: 200,
				headers: [
					['set-cookie', 'XSRF-TOKEN=xsrf-2; Path=/'],
					['set-cookie', 'access_token=access-1; Path=/'],
					['set-cookie', 'access_token=access-2; Path=/'],
					['set-cookie', 'refresh_token=refresh-1; Path=/'],
				],
			}),
		);
		const session = createInpiSession();
		await createInpiAuthClient(host, session).signIn();
		expect(fetch).toHaveBeenCalledTimes(2);
		// The cookies kept are the ones the next request sends.
		const read = vi.fn(async () => new Response('', { status: 404 }));
		const identity = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' });
		await createInpiApiClient(createFakeHost({ fetch: read }), session, () => identity).getRecord('FR9990042');
		expect(read).toHaveBeenCalledTimes(1);
		const headers = headersOf((read.mock.calls[0] as unknown as [string, RequestInit])[1]);
		expect(headers['x-xsrf-token']).toBe('xsrf-2');
		expect(headers['cookie']).toBe('XSRF-TOKEN=xsrf-2; access_token=access-2; session_token=refresh-1');
	});

	it('keeps no cookie whose Domain is another host', async () => {
		const { host, fetch } = hostAnswering(
			() => new Response('', { status: 401, headers: [['set-cookie', 'XSRF-TOKEN=elsewhere; Domain=example.test; Path=/']] }),
			loginAnswer,
		);
		const session = createInpiSession();
		const result = await createInpiAuthClient(host, session).signIn();
		expect(result).toMatchObject({ ok: false, error: { kind: 'sign_in_not_started', status: 401 } });
		// Kept, the cookie would have led to the login, sent with it.
		expect(fetch).toHaveBeenCalledTimes(1);
		for (const [, init] of fetch.mock.calls) expect(JSON.stringify(headersOf(init as RequestInit))).not.toContain('elsewhere');
		expect(session.hasSession()).toBe(false);
	});

	it('calls a first exchange without a usable XSRF-TOKEN sign_in_not_started, never unauthorized: the account was never sent', async () => {
		// unauthorized means one thing: INPI answered 401 to the login, which carried the account.
		for (const [label, answer, status] of [
			['401 without a cookie', () => new Response('', { status: 401 }), 401],
			['401 with an XSRF-TOKEN already ended', () => new Response('', { status: 401, headers: [['set-cookie', 'XSRF-TOKEN=xsrf-1; Max-Age=0; Path=/']] }), 401],
			['401 with an XSRF-TOKEN of another host', () => new Response('', { status: 401, headers: [['set-cookie', 'XSRF-TOKEN=xsrf-1; Domain=example.test; Path=/']] }), 401],
			['200 without a cookie', () => new Response('', { status: 200 }), 200],
		] as const) {
			const { host, fetch } = hostAnswering(answer, loginAnswer);
			const session = createInpiSession();
			expect(await createInpiAuthClient(host, session).signIn(), label).toMatchObject({ ok: false, error: { kind: 'sign_in_not_started', status } });
			expect(fetch, label).toHaveBeenCalledTimes(1);
			for (const [, init] of fetch.mock.calls) expect(JSON.stringify(init), label).not.toContain(PASSWORD);
			expect(session.hasSession(), label).toBe(false);
		}
	});

	it('keeps an XSRF-TOKEN whose Domain is inpi.fr, the parent of INPI’s host (RFC 6265 §5.3), and signs in with it', async () => {
		for (const domain of ['.inpi.fr', 'inpi.fr', 'INPI.FR', 'api-gateway.inpi.fr']) {
			const { host, fetch } = hostAnswering(() => new Response('', { status: 401, headers: [['set-cookie', `XSRF-TOKEN=xsrf-p; Domain=${domain}; Path=/`]] }), loginAnswer);
			const session = createInpiSession();
			expect(await createInpiAuthClient(host, session).signIn(), domain).toEqual({ ok: true, data: { signedIn: true } });
			expect(fetch, domain).toHaveBeenCalledTimes(2);
			const [loginUrl, loginInit] = fetch.mock.calls[1]!;
			expect(String(loginUrl), domain).toBe(LOGIN);
			expect(headersOf(loginInit as RequestInit)['x-xsrf-token'], domain).toBe('xsrf-p');
			expect(headersOf(loginInit as RequestInit)['cookie'], domain).toBe('XSRF-TOKEN=xsrf-p');
		}
	});

	it('refuses a Domain that is neither INPI’s host nor inpi.fr: one exchange, the cookie never sent', async () => {
		for (const domain of ['other.inpi.fr', 'fr', '.fr', 'evil-inpi.fr', 'inpi.fr.example.test', 'example.test', 'gateway.inpi.fr']) {
			const { host, fetch } = hostAnswering(() => new Response('', { status: 401, headers: [['set-cookie', `XSRF-TOKEN=xsrf-x; Domain=${domain}; Path=/`]] }), loginAnswer);
			const session = createInpiSession();
			expect(await createInpiAuthClient(host, session).signIn(), domain).toMatchObject({ ok: false, error: { kind: 'sign_in_not_started', status: 401 } });
			expect(fetch, domain).toHaveBeenCalledTimes(1);
			for (const [, init] of fetch.mock.calls) expect(JSON.stringify(headersOf(init as RequestInit)), domain).not.toContain('xsrf-x');
		}
	});

	it('gives a timeout of the first exchange as data: one exchange, no session', async () => {
		vi.useFakeTimers();
		const { host, fetch } = hostAnswering(hanging, loginAnswer);
		const session = createInpiSession();
		const pending = createInpiAuthClient(host, session).signIn();
		await vi.advanceTimersByTimeAsync(31_000);
		expect(await pending).toMatchObject({ ok: false, error: { kind: 'timeout' } });
		await vi.advanceTimersByTimeAsync(120_000);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(session.hasSession()).toBe(false);
	});

	it('stops after the login when it answers 429 or a 5xx, even with session cookies: two exchanges, no session', async () => {
		const tokens: Array<[string, string]> = [
			['set-cookie', 'access_token=access-1; Path=/'],
			['set-cookie', 'refresh_token=refresh-1; Path=/'],
		];
		for (const [status, kind, extra] of [
			[429, 'rate_limited', [['retry-after', '120']]],
			[500, 'server_error', []],
			[502, 'server_error', []],
			[503, 'unavailable', [['retry-after', '30']]],
		] as const) {
			const { host, fetch } = hostAnswering(xsrfAnswer, () => new Response('', { status, headers: [...tokens, ...extra.map(([n, v]) => [n, v] as [string, string])] }), loginAnswer);
			const session = createInpiSession();
			expect(await createInpiAuthClient(host, session).signIn(), String(status)).toMatchObject({ ok: false, error: { kind, status } });
			expect(fetch, String(status)).toHaveBeenCalledTimes(2);
			expect(session.hasSession(), String(status)).toBe(false);
		}
	});

	it('gives a timeout of the login as data: two exchanges, no session', async () => {
		vi.useFakeTimers();
		const { host, fetch } = hostAnswering(xsrfAnswer, hanging, loginAnswer);
		const session = createInpiSession();
		const pending = createInpiAuthClient(host, session).signIn();
		await vi.advanceTimersByTimeAsync(31_000);
		expect(await pending).toMatchObject({ ok: false, error: { kind: 'timeout' } });
		await vi.advanceTimersByTimeAsync(120_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(session.hasSession()).toBe(false);
	});

	it('starts each sign-in from nothing: a refused or failed sign-in leaves no session, neither the old one nor a cookie of the refusal', async () => {
		const refusedWithCookie: Answer = () => new Response('', { status: 401, headers: [['set-cookie', 'access_token=access-refused; Path=/']] });
		for (const [label, answers] of [
			['the login answers 401, with a cookie', [xsrfAnswer, refusedWithCookie]],
			['the first call answers 429', [() => new Response('', { status: 429 })]],
			['the first call gives no XSRF-TOKEN', [() => new Response('', { status: 401 })]],
		] as Array<[string, Answer[]]>) {
			const session = createInpiSession();
			expect(await createInpiAuthClient(hostAnswering(xsrfAnswer, loginAnswer).host, session).signIn(), label).toMatchObject({ ok: true });
			expect(session.hasSession(), label).toBe(true);
			const { host } = hostAnswering(...answers);
			expect((await createInpiAuthClient(host, session).signIn()).ok, label).toBe(false);
			expect(session.hasSession(), label).toBe(false);
		}
	});

	it('gives a refused login as data, with no third exchange and no session', async () => {
		const { host, fetch } = hostAnswering(xsrfAnswer, () => new Response('{"detail":"Bad credentials"}', { status: 401 }));
		const session = createInpiSession();
		// The message says what was observed, not that the keys are wrong (ADR 0043 decision 14).
		expect(await createInpiAuthClient(host, session).signIn()).toMatchObject({ ok: false, error: { kind: 'unauthorized', status: 401, message: 'INPI answered 401 to the login.' } });
		// The account was sent: the second exchange is the login.
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(String(fetch.mock.calls[1]![0])).toBe(LOGIN);
		expect(session.hasSession()).toBe(false);
	});

	it('stops after the first exchange when INPI answers 429, a 5xx, or nothing', async () => {
		for (const [answer, kind] of [
			[() => new Response('', { status: 429, headers: { 'retry-after': '120' } }), 'rate_limited'],
			[() => new Response('', { status: 502 }), 'server_error'],
			[() => Promise.reject(new TypeError('fetch failed')), 'network'],
		] as const) {
			const { host, fetch } = hostAnswering(answer);
			expect(await createInpiAuthClient(host, createInpiSession()).signIn()).toMatchObject({ ok: false, error: { kind } });
			expect(fetch).toHaveBeenCalledTimes(1);
		}
	});

	it('stops after the first exchange on a 429 or a 5xx, even when that answer sets the XSRF cookie', async () => {
		const xsrfCookie: [string, string] = ['set-cookie', 'XSRF-TOKEN=xsrf-1; Path=/'];
		for (const [status, kind, extra] of [
			[429, 'rate_limited', [['retry-after', '120']]],
			[500, 'server_error', []],
			[502, 'server_error', []],
			[503, 'unavailable', [['retry-after', '30']]],
		] as const) {
			const { host, fetch } = hostAnswering(() => new Response('', { status, headers: [xsrfCookie, ...extra.map(([n, v]) => [n, v] as [string, string])] }), loginAnswer);
			const session = createInpiSession();
			const result = await createInpiAuthClient(host, session).signIn();
			expect(result, String(status)).toMatchObject({ ok: false, error: { kind, status } });
			expect(fetch, String(status)).toHaveBeenCalledTimes(1);
			expect(session.hasSession(), String(status)).toBe(false);
		}
	});

	it('keeps the account out of every result and log line', async () => {
		const lines: string[] = [];
		for (const answers of [[xsrfAnswer, loginAnswer], [xsrfAnswer, () => new Response(`refused ${PASSWORD}`, { status: 401 })]] as Answer[][]) {
			const { host } = hostAnswering(...answers);
			host.logger.info = (message: string, ...rest: unknown[]) => void lines.push(JSON.stringify([message, rest]));
			host.logger.warn = host.logger.info;
			host.logger.error = host.logger.info;
			const result = await createInpiAuthClient(host, createInpiSession()).signIn();
			lines.push(JSON.stringify(result));
		}
		for (const line of lines) {
			expect(line).not.toContain(PASSWORD);
			expect(line).not.toContain(USERNAME);
			expect(line).not.toContain('access-1');
		}
	});

	it('never sends x-forwarded-for, and follows no redirect', async () => {
		const { host, fetch } = hostAnswering(xsrfAnswer, loginAnswer);
		await createInpiAuthClient(host, createInpiSession()).signIn();
		for (const [, init] of fetch.mock.calls) {
			expect(Object.keys(headersOf(init as RequestInit))).not.toContain('x-forwarded-for');
			expect((init as RequestInit).redirect).toBe('manual');
		}
	});
});
