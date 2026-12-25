import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createFakeHost, hostCredentials } from '../__tests__/fake-host.js';
import * as inpi from './index.js';

const { createInpiApiClient, createInpiAuthClient, createInpiSession, createSyntheticIdentity } = inpi;

// Invented test values: not real tokens.
const SECRETS = ['xsrf-1', 'access-1', 'refresh-1'];

async function signedIn(lines: string[]) {
	const answers = [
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
		fetch: async () => answers[index++]!(),
		credentials: { inpi: hostCredentials<'inpi'>({ username: 'cabinet@example.test', password: 'not-a-real-password-7x' }) },
	});
	const log = (message: string, ...rest: unknown[]) => void lines.push(`${message} ${inspect(rest, { depth: Infinity })}`);
	host.logger.info = log;
	host.logger.warn = log;
	host.logger.error = log;
	const session = createInpiSession();
	lines.push(JSON.stringify(await createInpiAuthClient(host, session).signIn()));
	return { session, log };
}

describe('the INPI session keeps its cookies to itself', () => {
	it('offers only hasSession and clear: no way to read, write or build a cookie', async () => {
		const { session } = await signedIn([]);
		expect(session.hasSession()).toBe(true);
		expect(Object.getOwnPropertyNames(Object.getPrototypeOf(session)).sort()).toEqual(['clear', 'constructor', 'hasSession']);
		expect(Object.getOwnPropertyNames(session)).toEqual([]);
		expect(Object.getOwnPropertyNames(session.constructor).filter((name) => !['length', 'name', 'prototype'].includes(name))).toEqual([]);
		expect(Object.keys(inpi).filter((name) => /cookie|absorb|jar|token/i.test(name))).toEqual([]);
	});

	it('leaks no cookie through serialization, inspection, results, errors or logs', async () => {
		const lines: string[] = [];
		const { session, log } = await signedIn(lines);
		lines.push(JSON.stringify(session), String(session), inspect(session, { showHidden: true, depth: Infinity }));
		const identity = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' });
		for (const answer of [
			() => new Response('access-1 refresh-1 xsrf-1', { status: 500 }),
			() => new Response('access-1', { status: 401 }),
			() => new Response('<fr-patent-document>access-1</fr-patent-document>', { status: 200 }),
			() => Promise.reject(new TypeError('fetch failed: access-1')),
		]) {
			const host = createFakeHost({ fetch: async () => answer() });
			host.logger.info = log;
			host.logger.warn = log;
			host.logger.error = log;
			const result = await createInpiApiClient(host, session, () => identity).getRecord('FR9990042');
			lines.push(JSON.stringify(result), inspect(result, { depth: Infinity }));
		}
		for (const line of lines) for (const secret of SECRETS) expect(line).not.toContain(secret);
	});
});

describe('the INPI session sends no expired cookie', () => {
	const T = Date.parse('2026-12-16T10:00:00Z');
	const PAST = 'Wed, 16 Dec 2026 09:00:00 GMT';
	const FUTURE = 'Wed, 16 Dec 2026 11:00:00 GMT';

	/** Sign in at T with these login cookies, then read once at `readAt`: the Cookie header sent, or null when nothing was sent. */
	async function cookieSentAt(loginCookies: string[], readAt: number): Promise<string | null> {
		const answers = [
			() => new Response('', { status: 401, headers: [['set-cookie', 'XSRF-TOKEN=xsrf-1; Path=/']] }),
			() => new Response('', { status: 200, headers: loginCookies.map((line) => ['set-cookie', line] as [string, string]) }),
		];
		let index = 0;
		const signInHost = createFakeHost({
			fetch: async () => answers[index++]!(),
			credentials: { inpi: hostCredentials<'inpi'>({ username: 'cabinet@example.test', password: 'not-a-real-password-7x' }) },
			now: T,
		});
		const session = createInpiSession();
		await createInpiAuthClient(signInHost, session).signIn();
		const sent: string[] = [];
		const readHost = createFakeHost({
			fetch: async (_input, init) => {
				sent.push(new Headers(init?.headers).get('cookie') ?? '');
				return new Response('', { status: 404 });
			},
			now: readAt,
		});
		const identity = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' });
		await createInpiApiClient(readHost, session, () => identity).getRecord('FR9990042');
		expect(sent.length).toBeLessThanOrEqual(1);
		return sent[0] ?? null;
	}

	const ACCESS = 'access_token=access-1; Path=/';
	const WITHOUT_REFRESH = 'XSRF-TOKEN=xsrf-1; access_token=access-1';
	const WITH_REFRESH = 'XSRF-TOKEN=xsrf-1; access_token=access-1; session_token=refresh-1';

	it('does not send a cookie whose Expires date has already passed', async () => {
		expect(await cookieSentAt([ACCESS, `refresh_token=refresh-1; Expires=${PAST}; Path=/`], T)).toBe(WITHOUT_REFRESH);
	});

	it('sends a cookie until its Expires date, and not after', async () => {
		const cookies = [ACCESS, `refresh_token=refresh-1; Expires=${FUTURE}; Path=/`];
		expect(await cookieSentAt(cookies, T + 30 * 60_000)).toBe(WITH_REFRESH);
		expect(await cookieSentAt(cookies, T + 61 * 60_000)).toBe(WITHOUT_REFRESH);
	});

	it('sends a cookie until its Max-Age runs out, and not after', async () => {
		const cookies = [ACCESS, 'refresh_token=refresh-1; Max-Age=60; Path=/'];
		expect(await cookieSentAt(cookies, T + 30_000)).toBe(WITH_REFRESH);
		expect(await cookieSentAt(cookies, T + 120_000)).toBe(WITHOUT_REFRESH);
	});

	it('lets Max-Age win over Expires, in either order', async () => {
		expect(await cookieSentAt([ACCESS, `refresh_token=refresh-1; Max-Age=3600; Expires=${PAST}`], T + 60_000)).toBe(WITH_REFRESH);
		expect(await cookieSentAt([ACCESS, `refresh_token=refresh-1; Expires=${PAST}; Max-Age=3600`], T + 60_000)).toBe(WITH_REFRESH);
		expect(await cookieSentAt([ACCESS, `refresh_token=refresh-1; Max-Age=0; Expires=${FUTURE}`], T)).toBe(WITHOUT_REFRESH);
		expect(await cookieSentAt([ACCESS, `refresh_token=refresh-1; Expires=${FUTURE}; Max-Age=60`], T + 120_000)).toBe(WITHOUT_REFRESH);
	});

	it('ignores an Expires or a Max-Age it cannot read', async () => {
		expect(await cookieSentAt([ACCESS, 'refresh_token=refresh-1; Expires=soon'], T + 24 * 3_600_000)).toBe(WITH_REFRESH);
		expect(await cookieSentAt([ACCESS, `refresh_token=refresh-1; Max-Age=abc; Expires=${PAST}`], T)).toBe(WITHOUT_REFRESH);
	});

	it('lets a cookie that has already ended remove the older one of the same name', async () => {
		expect(await cookieSentAt([ACCESS, 'refresh_token=refresh-1', `refresh_token=gone; Expires=${PAST}`], T)).toBe(WITHOUT_REFRESH);
		expect(await cookieSentAt([ACCESS, 'refresh_token=refresh-1', 'refresh_token=gone; Max-Age=0'], T)).toBe(WITHOUT_REFRESH);
	});

	it('sends nothing once the access token has expired', async () => {
		expect(await cookieSentAt(['access_token=access-1; Max-Age=60', 'refresh_token=refresh-1'], T + 120_000)).toBeNull();
		expect(await cookieSentAt([`access_token=access-1; Expires=${FUTURE}`, 'refresh_token=refresh-1'], T + 61 * 60_000)).toBeNull();
	});
});
