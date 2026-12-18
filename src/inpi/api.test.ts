import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createFakeHost, hostCredentials, type FakeHost } from '../__tests__/fake-host.js';
import {
	createInpiApiClient,
	createInpiAuthClient,
	createInpiSession,
	createSyntheticIdentity,
	InpiHostRefusal,
	type InpiExchangeFailure,
	type InpiSession,
	type SyntheticIdentity,
	type ValidatedIdentity,
} from './index.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

const NOTICE = 'https://api-gateway.inpi.fr/services/apidiffusion/api/brevets/notice/pubnum';
const SEARCH = 'https://api-gateway.inpi.fr/services/apidiffusion/api/brevets/search';
// Invented test values: not real keys or tokens.
const SYNTHETIC = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' });
/** A validated identity can only be forged in a test: the package gives no way to make one in C1. */
const validated = (address: string) => ({ kind: 'validated', address }) as unknown as ValidatedIdentity;

type Answer = (url: string, init: RequestInit) => Response | Promise<Response>;

/** A session signed in through the authentication client, against a fake INPI. */
async function signedInSession(): Promise<InpiSession> {
	const answers: Answer[] = [
		() => new Response('', { status: 401, headers: [['set-cookie', 'XSRF-TOKEN=xsrf-1; Path=/']] }),
		() =>
			new Response('', {
				status: 200,
				headers: [
					['set-cookie', 'access_token=access-1; Path=/'],
					['set-cookie', 'refresh_token=refresh-1; Path=/'],
				],
			}),
	];
	let index = 0;
	const host = createFakeHost({
		fetch: async (input, init) => answers[index++]!(String(input), init ?? {}),
		credentials: { inpi: hostCredentials<'inpi'>({ username: 'cabinet@example.test', password: 'not-a-real-password-7x' }) },
	});
	const session = createInpiSession();
	expect(await createInpiAuthClient(host, session).signIn()).toMatchObject({ ok: true });
	return session;
}

function apiHost(answer: Answer): { host: FakeHost; fetch: ReturnType<typeof vi.fn> } {
	const fetch = vi.fn(async (input: string | URL, init?: RequestInit) => answer(String(input), init ?? {}));
	return { host: createFakeHost({ fetch, now: Date.parse('2026-12-16T10:00:00Z') }), fetch };
}

function headersOf(init: RequestInit): Record<string, string> {
	const headers: Record<string, string> = {};
	new Headers(init.headers).forEach((value, name) => {
		headers[name] = value;
	});
	return headers;
}

afterEach(() => {
	vi.useRealTimers();
});

describe('the INPI API client: what it sends', () => {
	it('reads a record with one GET, the session cookies, the XSRF header and the identity', async () => {
		const { host, fetch } = apiHost(() => new Response(fixture('FR_MARKED.xml'), { status: 200 }));
		const result = await createInpiApiClient(host, await signedInSession(), () => SYNTHETIC).getRecord('FR9990042');
		expect(result).toMatchObject({ ok: true, data: { synthetic: 'inpi-double', publication: { number: '9990042' } } });
		expect(fetch).toHaveBeenCalledTimes(1);
		const [url, init] = fetch.mock.calls[0]!;
		expect(String(url)).toBe(`${NOTICE}/FR9990042`);
		expect((init as RequestInit).method).toBe('GET');
		expect((init as RequestInit).redirect).toBe('manual');
		const headers = headersOf(init as RequestInit);
		expect(headers['cookie']).toBe('XSRF-TOKEN=xsrf-1; access_token=access-1; session_token=refresh-1');
		expect(headers['x-xsrf-token']).toBe('xsrf-1');
		expect(headers['x-forwarded-for']).toBe('192.0.2.10');
		expect(headers['accept']).toBe('application/xml');
	});

	it('searches with one POST and its JSON body', async () => {
		const { host, fetch } = apiHost(() => new Response(fixture('SEARCH_MARKED.xml'), { status: 200 }));
		const result = await createInpiApiClient(host, await signedInSession(), () => SYNTHETIC).search({ collections: ['FR'], query: '[TIT=vanne]', position: 0, size: 20 });
		expect(result).toMatchObject({ ok: true, data: { count: 2, hits: [{ documentId: 'FR9990042' }, { documentId: 'FR9990043' }] } });
		expect(fetch).toHaveBeenCalledTimes(1);
		const [url, init] = fetch.mock.calls[0]!;
		expect(String(url)).toBe(SEARCH);
		expect((init as RequestInit).method).toBe('POST');
		expect(headersOf(init as RequestInit)['content-type']).toBe('application/json');
		expect(JSON.parse(String((init as RequestInit).body))).toEqual({ collections: ['FR'], query: '[TIT=vanne]', position: 0, size: 20 });
	});

	it('addresses api-gateway.inpi.fr with a synthetic identity too: routing to the double is the host’s, and the mark refuses only the answer', async () => {
		// A host that does not route to the double lets the request leave; the package then refuses the real answer.
		const { host, fetch } = apiHost(() => new Response(fixture('FR_UNMARKED.xml'), { status: 200 }));
		const result = await createInpiApiClient(host, await signedInSession(), () => SYNTHETIC).getRecord('FR9990042');
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(new URL(String(fetch.mock.calls[0]![0])).origin).toBe('https://api-gateway.inpi.fr');
		expect(result).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-missing' } });
	});
});

describe('the INPI API client: what it never sends', () => {
	it('sends nothing without a session', async () => {
		const { host, fetch } = apiHost(() => new Response(''));
		expect(await createInpiApiClient(host, createInpiSession(), () => SYNTHETIC).getRecord('FR9990042')).toMatchObject({ ok: false, error: { kind: 'no_session' } });
		expect(fetch).not.toHaveBeenCalled();
	});

	it('asks its identity provider before each request, and sends nothing once the provider gives none', async () => {
		const { host, fetch } = apiHost(() => new Response(fixture('FR_MARKED.xml'), { status: 200 }));
		let asked = 0;
		const provider = () => (asked++ === 0 ? SYNTHETIC : undefined);
		const client = createInpiApiClient(host, await signedInSession(), provider);
		expect(await client.getRecord('FR9990042')).toMatchObject({ ok: true });
		expect(await client.getRecord('FR9990042')).toMatchObject({ ok: false, error: { kind: 'no_identity' } });
		expect(asked).toBe(2);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('sends nothing without an identity', async () => {
		const { host, fetch } = apiHost(() => new Response(''));
		const client = createInpiApiClient(host, await signedInSession(), () => undefined);
		expect(await client.getRecord('FR9990042')).toMatchObject({ ok: false, error: { kind: 'no_identity' } });
		expect(fetch).not.toHaveBeenCalled();
	});

	it('refuses a forged validated identity at run time, whatever its address, and sends nothing', async () => {
		const session = await signedInSession();
		for (const address of ['8.8.8.8', '2a00:1450::1']) {
			const { host, fetch } = apiHost(() => new Response(fixture('FR_UNMARKED.xml'), { status: 200 }));
			const client = createInpiApiClient(host, session, () => validated(address));
			expect(await client.getRecord('FR9990042'), address).toMatchObject({ ok: false, error: { kind: 'identity_refused' } });
			expect(await client.search({ collections: ['FR'], query: '[TIT=vanne]', position: 0, size: 20 }), address).toMatchObject({ ok: false, error: { kind: 'identity_refused' } });
			expect(fetch, address).not.toHaveBeenCalled();
		}
	});

	it('refuses a synthetic identity not made by createSyntheticIdentity, and sends nothing', async () => {
		const session = await signedInSession();
		const forged = [{ kind: 'synthetic', address: '192.0.2.10' } as SyntheticIdentity, { ...SYNTHETIC }, Object.create(SYNTHETIC) as SyntheticIdentity];
		for (const identity of forged) {
			const { host, fetch } = apiHost(() => new Response(fixture('FR_MARKED.xml'), { status: 200 }));
			expect(await createInpiApiClient(host, session, () => identity).getRecord('FR9990042')).toMatchObject({ ok: false, error: { kind: 'identity_refused' } });
			expect(fetch).not.toHaveBeenCalled();
		}
	});

	it('cannot be turned into another identity by changing one it was given', async () => {
		expect(Object.isFrozen(createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' }))).toBe(true);
	});

	it('refuses a production identity in a range reserved for documentation, and sends nothing', async () => {
		const session = await signedInSession();
		for (const address of ['192.0.2.1', '198.51.100.7', '203.0.113.255', '2001:db8::5', 'not an address']) {
			const { host, fetch } = apiHost(() => new Response(''));
			expect(await createInpiApiClient(host, session, () => validated(address)).getRecord('FR9990042'), address).toMatchObject({ ok: false, error: { kind: 'identity_refused' } });
			expect(fetch).not.toHaveBeenCalled();
		}
	});

	it('sends nothing for an input it cannot send', async () => {
		const session = await signedInSession();
		const { host, fetch } = apiHost(() => new Response(''));
		const client = createInpiApiClient(host, session, () => SYNTHETIC);
		expect(await client.getRecord('FR999/../0042')).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(await client.getRecord('')).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		for (const input of [
			{ collections: ['FR'], query: '[TIT=vanne]', position: 501, size: 20 },
			{ collections: ['FR'], query: '[TIT=vanne]', position: 0, size: 501 },
			{ collections: ['FR'], query: '[TIT=vanne]', position: -1, size: 20 },
			{ collections: ['FR'], query: '[TIT=vanne]', position: 0, size: 2.5 },
			{ collections: [], query: '[TIT=vanne]', position: 0, size: 20 },
			{ collections: ['XX'], query: '[TIT=vanne]', position: 0, size: 20 },
			{ collections: ['FR'], query: '  ', position: 0, size: 20 },
		]) {
			expect(await client.search(input as never), JSON.stringify(input)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		}
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('the INPI API client: each answer is data, after exactly one exchange', () => {
	it.each([
		['getRecord', `${NOTICE}/FR9990042`, (client: ReturnType<typeof createInpiApiClient>) => client.getRecord('FR9990042')],
		['search', SEARCH, (client: ReturnType<typeof createInpiApiClient>) => client.search({ collections: ['FR'], query: '[TIT=vanne]', position: 0, size: 20 })],
	] as const)('after session_refused from %s, neither retries nor signs in, and keeps the session: the host decides', async (_name, url, call) => {
		const session = await signedInSession();
		const { host, fetch } = apiHost(() => new Response('', { status: 401 }));
		const client = createInpiApiClient(host, session, () => SYNTHETIC);
		expect(await call(client)).toMatchObject({ ok: false, error: { kind: 'session_refused', status: 401 } });
		// One exchange, to the API: no retry, no sign-in.
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(String(fetch.mock.calls[0]![0])).toBe(url);
		// The session is not cleared: the next call sends the same cookies, until the host signs in again or clears it.
		expect(session.hasSession()).toBe(true);
		await call(client);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(headersOf(fetch.mock.calls[1]![1] as RequestInit)['cookie']).toBe('XSRF-TOKEN=xsrf-1; access_token=access-1; session_token=refresh-1');
	});

	it('maps each status to its result, with INPI’s Retry-After', async () => {
		const session = await signedInSession();
		const cases: Array<[Response, Record<string, unknown>]> = [
			[new Response('', { status: 400 }), { kind: 'bad_request', status: 400 }],
			[new Response('', { status: 401 }), { kind: 'session_refused', status: 401 }],
			[new Response('', { status: 403 }), { kind: 'forbidden', status: 403 }],
			[new Response('', { status: 404 }), { kind: 'not_found', status: 404 }],
			[new Response('', { status: 429, headers: { 'retry-after': '120' } }), { kind: 'rate_limited', status: 429, retryAfterSeconds: 120 }],
			[new Response('', { status: 429, headers: { 'retry-after': 'Wed, 16 Dec 2026 10:05:00 GMT' } }), { kind: 'rate_limited', status: 429, retryAfterSeconds: 300 }],
			[new Response('', { status: 429, headers: { 'retry-after': '99999999999999999999' } }), { kind: 'rate_limited', status: 429, retryAfterSeconds: 'unrepresentable' }],
			[new Response('', { status: 429, headers: { 'retry-after': 'Fri, 31 Dec 999999 23:59:59 GMT' } }), { kind: 'rate_limited', status: 429, retryAfterSeconds: 'unrepresentable' }],
			[new Response('', { status: 503, headers: { 'retry-after': '30' } }), { kind: 'unavailable', status: 503, retryAfterSeconds: 30 }],
			[new Response('', { status: 429 }), { kind: 'rate_limited', status: 429 }],
			[new Response('', { status: 503 }), { kind: 'unavailable', status: 503 }],
			[new Response('', { status: 500 }), { kind: 'server_error', status: 500 }],
			[new Response('', { status: 502 }), { kind: 'server_error', status: 502 }],
			[new Response('', { status: 302, headers: { location: 'https://example.test/' } }), { kind: 'unexpected_status', status: 302 }],
		];
		for (const [response, error] of cases) {
			const { host, fetch } = apiHost(() => response);
			expect(await createInpiApiClient(host, session, () => SYNTHETIC).getRecord('FR9990042'), JSON.stringify(error)).toStrictEqual({ ok: false, error: { ...error, message: expect.any(String) } });
			expect(fetch).toHaveBeenCalledTimes(1);
		}
	});

	it('names the pause retryAfterSeconds: absent, a number of seconds, or unrepresentable', () => {
		expectTypeOf<InpiExchangeFailure>().toHaveProperty('retryAfterSeconds');
		expectTypeOf<InpiExchangeFailure['retryAfterSeconds']>().toEqualTypeOf<number | 'unrepresentable' | undefined>();
		expectTypeOf<InpiExchangeFailure>().not.toHaveProperty('retryAfter');
	});

	it('reads Retry-After in each HTTP-date format, and never drops or shortens a pause it cannot read', async () => {
		const session = await signedInSession();
		const retryAfterOf = async (value: string | null) => {
			const { host } = apiHost(() => new Response('', { status: 429, headers: value === null ? {} : { 'retry-after': value } }));
			const result = await createInpiApiClient(host, session, () => SYNTHETIC).getRecord('FR9990042');
			expect(result, String(value)).toMatchObject({ ok: false, error: { kind: 'rate_limited' } });
			return result.ok ? 'no error' : result.error.retryAfterSeconds;
		};
		// The clock of apiHost is Wed, 16 Dec 2026 10:00:00 GMT.
		for (const [value, expected] of [
			['Wed, 16 Dec 2026 10:05:00 GMT', 300], // IMF-fixdate
			['Wednesday, 16-Dec-26 10:05:00 GMT', 300], // RFC 850
			['Wed Dec 16 10:05:00 2026', 300], // asctime
			['Sat Jan  2 10:00:00 2027', 1_468_800], // asctime, a day of one digit
			['Tuesday, 16-Dec-80 10:00:00 GMT', 0], // RFC 850: more than 50 years ahead is the past century
			['Wed, 16 Dec 2026 09:00:00 GMT', 0], // already past
			['soon', 'unrepresentable'],
			['', 'unrepresentable'],
			['-5', 'unrepresentable'],
			['Thu, 16 Dec 2026 10:05:00 GMT', 'unrepresentable'], // the day of the week is wrong
			['Tue, 31 Feb 2026 10:00:00 GMT', 'unrepresentable'], // no such day
			['Mon, 00 Dec 2026 10:00:00 GMT', 'unrepresentable'], // no day 00
			['Fri, 32 Dec 2026 10:00:00 GMT', 'unrepresentable'], // no day 32
			['Wed, 16 Dec 2026 25:00:00 GMT', 'unrepresentable'], // no such hour
			['Wed, 16 Dec 2026 10:60:00 GMT', 'unrepresentable'], // no such minute
			['Wed, 16 Dec 2026 10:04:61 GMT', 'unrepresentable'], // no such second
			['Wed, 16 Dec 2026 10:04:60 GMT', 300], // a leap second
			['Tue, 31 Feb 2026 10:00:60 GMT', 'unrepresentable'], // a leap second does not hide a wrong day
			['wed, 16 dec 2026 10:05:00 gmt', 'unrepresentable'], // HTTP-dates are case-sensitive
			['Wed, 16 Dec 2026 10:05:00 +0000', 'unrepresentable'],
			['Wed Dec 16 10:05:00 2026 GMT', 'unrepresentable'],
		] as const) {
			expect(await retryAfterOf(value), JSON.stringify(value)).toEqual(expected);
		}
		expect(await retryAfterOf(null)).toBeUndefined();
	});

	it('returns a 429 at once: no wait, no second exchange', async () => {
		vi.useFakeTimers();
		const session = await signedInSession();
		const { host, fetch } = apiHost(() => new Response('', { status: 429, headers: { 'retry-after': '3600' } }));
		const result = await createInpiApiClient(host, session, () => SYNTHETIC).getRecord('FR9990042');
		expect(result).toMatchObject({ ok: false, error: { kind: 'rate_limited' } });
		expect(vi.getTimerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(4_000_000);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('gives a timeout as data after one exchange', async () => {
		vi.useFakeTimers();
		const session = await signedInSession();
		const { host, fetch } = apiHost(
			(_url, init) =>
				new Promise<Response>((_resolve, reject) => {
					init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
				}),
		);
		const pending = createInpiApiClient(host, session, () => SYNTHETIC).getRecord('FR9990042');
		await vi.advanceTimersByTimeAsync(31_000);
		expect(await pending).toMatchObject({ ok: false, error: { kind: 'timeout' } });
		await vi.advanceTimersByTimeAsync(120_000);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('gives one fixed message for each kind of failure, never built from INPI\'s answer', async () => {
		const session = await signedInSession();
		const messages = new Map<string, Set<string>>();
		for (const status of [400, 401, 403, 404, 418, 429, 500, 502, 503, 504, 302, 307]) {
			const { host } = apiHost(() => new Response('', { status }));
			const result = await createInpiApiClient(host, session, () => SYNTHETIC).getRecord('FR9990042');
			if (result.ok) throw new Error(`status ${status} gave data`);
			expect(result.error.message, String(status)).not.toContain(String(status));
			messages.set(result.error.kind, (messages.get(result.error.kind) ?? new Set()).add(result.error.message));
		}
		for (const [kind, set] of messages) expect(set.size, kind).toBe(1);
	});

	it('gives a network failure and a refusal of the host as data, with no second exchange', async () => {
		const session = await signedInSession();
		for (const [thrown, kind] of [
			[new TypeError('fetch failed'), 'network'],
			[new InpiHostRefusal('no reservation'), 'refused_by_host'],
		] as const) {
			const { host, fetch } = apiHost(() => Promise.reject(thrown));
			expect(await createInpiApiClient(host, session, () => SYNTHETIC).getRecord('FR9990042')).toMatchObject({ ok: false, error: { kind } });
			expect(fetch).toHaveBeenCalledTimes(1);
		}
	});

	it('keeps the cookies out of every result', async () => {
		const session = await signedInSession();
		for (const status of [200, 401, 429, 500]) {
			const { host } = apiHost(() => new Response(status === 200 ? fixture('FR_MARKED.xml') : 'access-1 refresh-1', { status }));
			const text = JSON.stringify(await createInpiApiClient(host, session, () => SYNTHETIC).getRecord('FR9990042'));
			expect(text).not.toContain('access-1');
			expect(text).not.toContain('refresh-1');
			expect(text).not.toContain('xsrf-1');
		}
	});
});

describe('the INPI API client: what it expects comes from its identity', () => {
	it('expects synthetic data with a synthetic identity', async () => {
		const { host } = apiHost(() => new Response(fixture('FR_UNMARKED.xml'), { status: 200 }));
		expect(await createInpiApiClient(host, await signedInSession(), () => SYNTHETIC).getRecord('FR9990042')).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-missing' } });
	});

	// REQUIRED LATER: when an approved constructor of a production identity (ValidatedIdentity) exists,
	// test real-data access through this client: a ValidatedIdentity gives `expect: 'real'`, an unmarked
	// record is read with `synthetic: null`, and a marked one is refused with `synthetic-mark-in-real-data`.
	// In C1 every ValidatedIdentity is refused, so this is tested at the parsers only (record.test.ts, search.test.ts).
	it('reads no real data in C1: a validated identity is refused before any request, marked or not', async () => {
		const session = await signedInSession();
		for (const name of ['FR_UNMARKED.xml', 'FR_MARKED.xml']) {
			const { host, fetch } = apiHost(() => new Response(fixture(name), { status: 200 }));
			expect(await createInpiApiClient(host, session, () => validated('8.8.8.8')).getRecord('FR9990042'), name).toMatchObject({ ok: false, error: { kind: 'identity_refused' } });
			expect(fetch, name).not.toHaveBeenCalled();
		}
	});
});
