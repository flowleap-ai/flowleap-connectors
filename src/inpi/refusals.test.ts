import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createFakeHost, hostCredentials } from '../__tests__/fake-host.js';
import {
	createInpiApiClient,
	createInpiAuthClient,
	createInpiSession,
	createSyntheticIdentity,
	InpiHostRefusal,
	INPI_AUTHENTICATE_URL,
	INPI_LOGIN_URL,
	type InpiExchangeFailureKind,
	type CredentialLookup,
	type InpiExchangeResult,
	type InpiIdentityProvider,
	type InpiSession,
	type ValidatedIdentity,
} from './index.js';

/**
 * The three refusals of INPI's 401 (the founder's review of PR #6, points 1 and 3):
 *
 * - `sign_in_not_started`: the first GET gave no usable XSRF-TOKEN; the account was never sent;
 * - `unauthorized`: the login POST was sent with the account, and INPI answered 401;
 * - `session_refused`: an API call answered 401; the session is no longer accepted.
 *
 * The connector reports what happened; the host decides what it means. In
 * particular, `unauthorized` is not proof that the keys are wrong: INPI may
 * require an identity that the sign-in does not send (ADR 0043 decision 14).
 */

// Invented test values: not real keys or tokens.
const USERNAME = 'cabinet@example.test';
const PASSWORD = 'not-a-real-password-7x';
const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

type Client = 'sign-in' | 'api';

/**
 * The model: for every failure kind, which client may give it, and whether it
 * says that INPI answered 401 to the login, which carried the account (a fact,
 * not proof that the keys are wrong). `satisfies Record<…>`
 * makes TypeScript (`npm run check`, through tsconfig.inpi-tests.json) refuse
 * a kind that is not classified here, and a kind that does not exist.
 */
const MODEL = {
	not_configured: { from: ['sign-in'], loginAnswered401: false },
	keys_required: { from: ['sign-in'], loginAnswered401: false },
	sign_in_not_started: { from: ['sign-in'], loginAnswered401: false },
	unauthorized: { from: ['sign-in'], loginAnswered401: true },
	session_refused: { from: ['api'], loginAnswered401: false },
	refused_by_host: { from: ['sign-in', 'api'], loginAnswered401: false },
	no_session: { from: ['api'], loginAnswered401: false },
	no_identity: { from: ['api'], loginAnswered401: false },
	identity_refused: { from: ['api'], loginAnswered401: false },
	bad_input: { from: ['api'], loginAnswered401: false },
	bad_request: { from: ['sign-in', 'api'], loginAnswered401: false },
	forbidden: { from: ['sign-in', 'api'], loginAnswered401: false },
	not_found: { from: ['sign-in', 'api'], loginAnswered401: false },
	rate_limited: { from: ['sign-in', 'api'], loginAnswered401: false },
	unavailable: { from: ['sign-in', 'api'], loginAnswered401: false },
	server_error: { from: ['sign-in', 'api'], loginAnswered401: false },
	unexpected_status: { from: ['sign-in', 'api'], loginAnswered401: false },
	timeout: { from: ['sign-in', 'api'], loginAnswered401: false },
	network: { from: ['sign-in', 'api'], loginAnswered401: false },
	malformed: { from: ['sign-in', 'api'], loginAnswered401: false },
	'synthetic-mark-missing': { from: ['api'], loginAnswered401: false },
	'synthetic-mark-unknown': { from: ['api'], loginAnswered401: false },
	'synthetic-mark-in-real-data': { from: ['api'], loginAnswered401: false },
} as const satisfies Record<InpiExchangeFailureKind, { readonly from: readonly Client[]; readonly loginAnswered401: boolean }>;

type Answer = () => Response | Promise<Response>;

/** What one scenario did: its result, and each request the host received. */
interface Run {
	readonly client: Client;
	readonly result: InpiExchangeResult<unknown>;
	readonly requests: ReadonlyArray<{ readonly url: string; readonly method: string; readonly body: string; readonly status: number | null }>;
}

interface RunOptions {
	readonly session?: InpiSession;
	readonly credentials?: CredentialLookup<'inpi'>;
	readonly identity?: InpiIdentityProvider;
	readonly number?: string;
}

async function run(client: Client, answers: Answer[], options: RunOptions = {}): Promise<Run> {
	const session = options.session ?? createInpiSession();
	const requests: Array<{ url: string; method: string; body: string; status: number | null }> = [];
	const host = createFakeHost({
		fetch: async (input, init) => {
			const answer = answers[requests.length];
			const request = { url: String(input), method: init?.method ?? 'GET', body: String(init?.body ?? ''), status: null as number | null };
			requests.push(request);
			if (!answer) throw new Error(`unexpected exchange ${requests.length}`);
			const response = await answer();
			request.status = response.status;
			return response;
		},
		credentials: { inpi: options.credentials ?? hostCredentials<'inpi'>({ username: USERNAME, password: PASSWORD }) },
	});
	const synthetic = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' });
	const result =
		client === 'sign-in'
			? await createInpiAuthClient(host, session).signIn()
			: await createInpiApiClient(host, session, options.identity ?? (() => synthetic)).getRecord(options.number ?? 'FR9990042');
	return { client, result, requests };
}

const xsrf = (status: number, extra = ''): Answer => () => new Response('', { status, headers: [['set-cookie', `XSRF-TOKEN=xsrf-1; Path=/${extra}`]] });
const tokens: Answer = () =>
	new Response('', {
		status: 200,
		headers: [
			['set-cookie', 'access_token=access-1; Path=/'],
			['set-cookie', 'refresh_token=refresh-1; Path=/'],
		],
	});
const status = (code: number): Answer => () => new Response('', { status: code });
const offline: Answer = () => Promise.reject(new TypeError('fetch failed'));
const refusedByHost: Answer = () => Promise.reject(new InpiHostRefusal('no budget'));

const FIRST_ANSWERS: Answer[] = [
	xsrf(401),
	xsrf(200),
	status(401),
	status(200),
	xsrf(401, '; Max-Age=0'),
	xsrf(401, '; Domain=example.test'),
	status(400),
	status(403),
	status(404),
	status(429),
	status(500),
	status(503),
	status(302),
	offline,
	refusedByHost,
];
const LOGIN_ANSWERS: Answer[] = [tokens, status(200), status(400), status(401), status(403), status(404), status(429), status(500), status(503), status(302), offline, refusedByHost];
const API_ANSWERS: Answer[] = [
	() => new Response(fixture('FR_MARKED.xml'), { status: 200 }),
	() => new Response(fixture('FR_UNMARKED.xml'), { status: 200 }),
	() => new Response('not xml', { status: 200 }),
	status(400),
	status(401),
	status(403),
	status(404),
	status(429),
	status(500),
	status(503),
	status(302),
	offline,
	refusedByHost,
];

async function signedIn(): Promise<InpiSession> {
	const session = createInpiSession();
	const { result } = await run('sign-in', [xsrf(401), tokens], { session });
	expect(result.ok).toBe(true);
	return session;
}

/** A validated identity can only be forged in a test: the package gives no way to make one in C1. */
const forged = { kind: 'validated', address: '203.0.113.1' } as unknown as ValidatedIdentity;

/** Every sign-in and every read of the scenarios above, and each refusal before any exchange. Built once. */
async function buildRuns(): Promise<Run[]> {
	const runs: Run[] = [];
	for (const first of FIRST_ANSWERS) {
		for (const login of LOGIN_ANSWERS) runs.push(await run('sign-in', [first, login]));
	}
	runs.push(await run('sign-in', [], { credentials: { status: 'missing' } }));
	runs.push(await run('sign-in', [], { credentials: { status: 'required' } }));
	for (const answer of API_ANSWERS) runs.push(await run('api', [answer], { session: await signedIn() }));
	const unknownMark = () => new Response(fixture('FR_MARKED.xml').replace('flowleap-synthetic="inpi-double"', 'flowleap-synthetic="other"'), { status: 200 });
	runs.push(await run('api', [unknownMark], { session: await signedIn() }));
	runs.push(await run('api', []));
	runs.push(await run('api', [], { session: await signedIn(), identity: () => undefined }));
	runs.push(await run('api', [], { session: await signedIn(), identity: () => forged }));
	runs.push(await run('api', [], { session: await signedIn(), number: 'x' }));
	return runs;
}
let built: Promise<Run[]> | undefined;
const allRuns = () => (built ??= buildRuns());

const sentTheAccount = (r: Run) => r.requests.some((request) => request.body.includes(PASSWORD));

describe('the three refusals of a 401: what happened, never what it means', () => {
	it('says only of unauthorized that the login was answered 401: the model', () => {
		expect(Object.entries(MODEL).filter(([, kind]) => kind.loginAnswered401).map(([kind]) => kind)).toEqual(['unauthorized']);
	});

	it('reaches every kind of the model but two, so that no check below is empty', async () => {
		const seen = new Set((await allRuns()).flatMap((r) => (r.result.ok ? [] : [r.result.error.kind])));
		const unreached = Object.keys(MODEL).filter((kind) => !seen.has(kind as keyof typeof MODEL));
		// timeout needs a 30-second wait: auth.test.ts and api.test.ts cover it with fake timers.
		// synthetic-mark-in-real-data needs an identity that expects real data: none passes in C1.
		expect(unreached).toEqual(['timeout', 'synthetic-mark-in-real-data']);
	});

	it('gives each failure kind only from a client the model allows', async () => {
		for (const r of await allRuns()) {
			if (r.result.ok) continue;
			const kind = r.result.error.kind;
			expect(MODEL[kind].from as readonly Client[], `${r.client}: ${kind}`).toContain(r.client);
		}
	});

	it('gives unauthorized exactly when the login POST was sent with the account and INPI answered 401', async () => {
		for (const r of await allRuns()) {
			const last = r.requests.at(-1);
			const loginRefused = r.client === 'sign-in' && last?.url === INPI_LOGIN_URL && last.method === 'POST' && last.body.includes(PASSWORD) && last.status === 401;
			const kind = r.result.ok ? 'ok' : r.result.error.kind;
			expect(kind === 'unauthorized', `${JSON.stringify(r.requests.map((q) => [q.url, q.status]))} → ${kind}`).toBe(loginRefused);
		}
	});

	it('gives sign_in_not_started only after the first GET, the account never sent, with INPI’s status', async () => {
		let seen = 0;
		for (const r of await allRuns()) {
			if (r.result.ok || r.result.error.kind !== 'sign_in_not_started') continue;
			seen++;
			expect(r.requests).toHaveLength(1);
			expect(r.requests[0]!.url).toBe(INPI_AUTHENTICATE_URL);
			expect(sentTheAccount(r)).toBe(false);
			expect(r.result.error.status).toBe(r.requests[0]!.status);
		}
		// A 401 or a 200 without a usable cookie, after each login answer that never came.
		expect(seen).toBe(4 * LOGIN_ANSWERS.length);
	});

	it('gives session_refused only from an API call answered 401, the account never sent', async () => {
		let seen = 0;
		for (const r of await allRuns()) {
			if (r.result.ok || r.result.error.kind !== 'session_refused') continue;
			seen++;
			expect(r.client).toBe('api');
			expect(r.requests).toHaveLength(1);
			expect(r.requests[0]!.status).toBe(401);
			expect(r.result.error.status).toBe(401);
			expect(sentTheAccount(r)).toBe(false);
		}
		expect(seen).toBe(1);
	});
});
