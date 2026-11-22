/*---------------------------------------------------------------------------------------------
 *  OPS fault bodies: the fault code and message are read, the XML never goes out.
 *
 *  The fixture is the body OPS sends with a 404 for a number it does not hold
 *  (`/published-data/publication/docdb/EP.9999999/biblio`). It was written from
 *  the OPS fault format, not recorded on a live call.
 *--------------------------------------------------------------------------------------------*/

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createFakeHost, type FakeHost } from '../__tests__/fake-host.js';
import { createContext, type ConnectorContext } from '../context.js';
import { OpsFaultError, parseOpsFault } from './fault.js';
import { opsFetch } from './fetch.js';

vi.mock('./throttle.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('./throttle.js')>()),
	applyThrottling: vi.fn(async () => ({ waitedMs: 0 })),
	handleThrottleResponse: vi.fn(),
}));

vi.mock('./auth.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('./auth.js')>()),
	getAccessToken: vi.fn(async () => 'test-access-token'),
}));

const FAULT_404 = readFileSync(new URL('./__fixtures__/fault-404-entity-not-found.xml', import.meta.url), 'utf8');

describe('parseOpsFault', () => {
	it('reads the code and the message of the 404 fault body', () => {
		expect(parseOpsFault(FAULT_404)).toEqual({ code: 'SERVER.EntityNotFound', message: 'No results found' });
	});

	it('reads a fault with a namespace prefix and escaped text', () => {
		const body = '<ops:fault xmlns:ops="http://ops.epo.org"><ops:code>CLIENT.InvalidReference</ops:code>' +
			'<ops:message>Reference &lt;EP.1&gt; is not valid &amp; was rejected</ops:message></ops:fault>';
		const fault = parseOpsFault(body);
		expect(fault.code).toBe('CLIENT.InvalidReference');
		expect(fault.message).toBe('Reference EP.1 is not valid & was rejected');
		expect(fault.message).not.toMatch(/[<>]/);
	});

	it('gives nothing for a body that is not an OPS fault', () => {
		expect(parseOpsFault('<html><body><code>x</code><message>y</message><h1>404 Not Found</h1></body></html>')).toEqual({});
		expect(parseOpsFault('')).toEqual({});
	});

	it('limits the length of the fault message', () => {
		const fault = parseOpsFault(`<fault><code>CLIENT.X</code><message>${'a'.repeat(5000)}</message></fault>`);
		expect(fault.message).toHaveLength(200);
	});
});

describe('opsFetch on an OPS 4xx', () => {
	let fetchStub: ReturnType<typeof vi.fn>;
	let host: FakeHost;
	let ctx: ConnectorContext;

	beforeEach(() => {
		vi.useFakeTimers();
		fetchStub = vi.fn(async () => new Response(FAULT_404, { status: 404, headers: { 'Content-Type': 'application/xml' } }));
		host = createFakeHost({ fetch: (input, init) => fetchStub(input, init) });
		ctx = createContext(host);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	it('throws a typed fault with no XML in the message, and does not try again', async () => {
		const error = await opsFetch(ctx, '/published-data/publication/docdb/EP.9999999/biblio').catch((e: unknown) => e);

		expect(error).toBeInstanceOf(OpsFaultError);
		const fault = error as OpsFaultError;
		expect({ status: fault.status, code: fault.faultCode, message: fault.message }).toEqual({
			status: 404,
			code: 'SERVER.EntityNotFound',
			message: 'OPS error 404: SERVER.EntityNotFound: No results found',
		});
		expect(fault.message).not.toMatch(/[<>]|xmlns/);
		// A 404 is the same on each attempt: one call, not three.
		expect(fetchStub).toHaveBeenCalledTimes(1);
	});

	it('keeps an HTML body out of the message', async () => {
		fetchStub.mockImplementation(async () => new Response('<html><body><h1>403 Forbidden</h1></body></html>', { status: 403 }));

		const attempt = opsFetch(ctx, '/published-data/publication/docdb/EP.1000000/biblio', { maxRetries: 1 });

		await expect(attempt).rejects.toThrow(/^OPS error 403$/);
	});
});
