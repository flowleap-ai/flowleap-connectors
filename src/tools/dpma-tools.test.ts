import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createFakeHost, hostCredentials } from '../__tests__/fake-host.js';
import type { CredentialLookup } from '../host.js';
import { createConnectors, dpmaTools, ErrorCodes, officeTools, ToolError, toolInputJsonSchema, type ToolContext, type ToolDefinition } from '../index.js';

const fixture = (name: string) => readFileSync(new URL(`../dpma/__fixtures__/${name}`, import.meta.url), 'utf8');
const BASE = 'https://dpmaconnect.dpma.de/dpmaws/rest-services/DPMAregisterPatService';

/** A context over a DPMA that answers each call with `answer`. */
function over(answer: (url: string) => Response) {
	const fetch = vi.fn(async (input: string | URL) => answer(String(input)));
	const ctx: ToolContext = { connectors: createConnectors(createFakeHost({ fetch, credentials: { dpma: hostCredentials<'dpma'>({ username: 'u', password: 'p' }) } })) };
	return { ctx, fetch };
}

const byName = new Map(dpmaTools().map((definition) => [definition.name, definition]));
const toolNamed = (name: string) => byName.get(name) as ToolDefinition;

async function run(name: string, input: unknown, ctx: ToolContext): Promise<Record<string, unknown>> {
	const definition = toolNamed(name);
	return (await definition.handler(definition.input.parse(input), ctx)) as Record<string, unknown>;
}

async function failure(name: string, input: unknown, ctx: ToolContext): Promise<ToolError> {
	const error = await run(name, input, ctx).then(
		() => undefined,
		(thrown: unknown) => thrown,
	);
	expect(error).toBeInstanceOf(ToolError);
	return error as ToolError;
}

describe('dpmaTools()', () => {
	it('lists the three DPMA tools, each read-only with a title and an object schema', () => {
		expect(dpmaTools().map((definition) => [definition.name, definition.access])).toEqual([
			['search_dpma_register', 'dpma'],
			['get_dpma_register_record', 'dpma'],
			['get_dpma_search_syntax', 'none'],
		]);
		for (const definition of dpmaTools()) {
			expect(definition.annotations, definition.name).toMatchObject({ readOnlyHint: true, destructiveHint: false });
			expect(definition.description.length, definition.name).toBeGreaterThan(40);
			expect(toolInputJsonSchema(definition), definition.name).toMatchObject({ type: 'object' });
		}
		expect(toolNamed('search_dpma_register').annotations?.title).toBe('Search DPMA register');
	});

	it('is not part of officeTools(): only the door of the firm app registers it', () => {
		for (const definition of officeTools()) {
			expect(definition.name).not.toMatch(/dpma/i);
			expect(definition.access as string).not.toBe('dpma');
		}
	});
});

describe('search_dpma_register', () => {
	it('answers the hit list with its counts', async () => {
		const { ctx, fetch } = over(() => new Response(fixture('patent_search.xml')));
		const answer = await run('search_dpma_register', { query: 'TI=Elektrofahrzeug' }, ctx);
		expect(answer).toMatchObject({ query: 'TI=Elektrofahrzeug', hitCount: 4, hitsTotal: 4, hitsReturned: 4, offset: 0, truncated: false, limited: false, documentHits: 3923 });
		expect((answer.hits as { leadingRegisteredNumber: string }[])[0]?.leadingRegisteredNumber).toBe('82337144');
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/search/${encodeURIComponent('TI=Elektrofahrzeug')}`);
	});

	it('gives a page of the hits, with the next offset and a hint', async () => {
		const { ctx } = over(() => new Response(fixture('patent_search.xml')));
		const answer = await run('search_dpma_register', { query: 'TI=Elektrofahrzeug', limit: '2', offset: 1 }, ctx);
		expect(answer).toMatchObject({ hitsTotal: 4, hitsReturned: 2, offset: 1, truncated: true, nextOffset: 3 });
		expect((answer.hits as { leadingRegisteredNumber: string }[]).map((hit) => hit.leadingRegisteredNumber)).toEqual(['83032274', '83084088']);
		expect(answer.hint).toMatch(/offset=3/);
	});

	it('says when the DPMA cut the list at its hit limit', async () => {
		const { ctx } = over(() => new Response(fixture('patent_search_limited.xml')));
		const answer = await run('search_dpma_register', { query: 'ST=erloschen' }, ctx);
		expect(answer).toMatchObject({ limited: true });
		expect(answer.hint).toMatch(/narrower query/);
	});

	it('refuses a query that is not valid before any call', async () => {
		const { ctx, fetch } = over(() => new Response(fixture('patent_search.xml')));
		const error = await failure('search_dpma_register', { query: 'INH=(Bosch' }, ctx);
		expect(error).toMatchObject({ status: 422, code: ErrorCodes.INVALID_INPUT });
		expect(error.message).toContain('unclosed parentheses');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('gives the query failure of the DPMA as invalid input', async () => {
		const { ctx } = over(() => new Response(fixture('patent_search_error.xml')));
		expect(await failure('search_dpma_register', { query: 'TI=x' }, ctx)).toMatchObject({ status: 422, code: ErrorCodes.INVALID_INPUT, details: { provider: 'dpma' } });
	});
});

describe('get_dpma_register_record', () => {
	it('reads a record by its file number', async () => {
		const { ctx, fetch } = over(() => new Response(fixture('patent_info_ep_application.xml')));
		const answer = await run('get_dpma_register_record', { number: 'E247834666' }, ctx);
		expect(answer).toMatchObject({ applicationNumber: '24783466.6', eventsTotal: 3, eventsReturned: 3, eventsOffset: 0 });
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${BASE}/getRegisterInfo/E247834666`]);
	});

	it('reads a record by its publication number', async () => {
		const { ctx, fetch } = over((url) => new Response(fixture(url.includes('/search/') ? 'patent_search_pct.xml' : 'patent_info_pct.xml')));
		const answer = await run('get_dpma_register_record', { number: 'WO 2020/001234 A1' }, ctx);
		expect(answer).toMatchObject({ applicationNumber: 'PCT/CN2019/089592' });
		expect(fetch.mock.calls[1]![0]).toBe(`${BASE}/getRegisterInfo/CN2019089592`);
	});

	it('gives a page of the events, newest last as the register gives them, with the totals', async () => {
		const { ctx } = over(() => new Response(fixture('patent_info_de_related_documents.xml')));
		const answer = await run('get_dpma_register_record', { number: '1020190032535', events_limit: 5, events_offset: '5' }, ctx);
		expect(answer).toMatchObject({ eventsTotal: 12, eventsReturned: 5, eventsOffset: 5, eventsNextOffset: 10 });
		expect(answer.events).toHaveLength(5);
		expect(answer.hint).toMatch(/events_offset=10/);
		// The rest of the record is whole.
		expect(answer).toMatchObject({ dueDate: '2027-03-31' });
		expect(answer.relatedDocuments).toHaveLength(2);
	});
});

describe('the failures of the DPMA tools', () => {
	const credentialHost = (dpma: CredentialLookup<'dpma'>) => {
		const fetch = vi.fn(async () => new Response(''));
		return { ctx: { connectors: createConnectors(createFakeHost({ fetch, credentials: { dpma } })) } as ToolContext, fetch };
	};

	it('asks for a DPMA access when the host has none, or refuses it to the caller', async () => {
		for (const lookup of [{ status: 'missing' } as const, { status: 'required' } as const]) {
			const { ctx, fetch } = credentialHost(lookup);
			expect(await failure('get_dpma_register_record', { number: 'E247834666' }, ctx)).toMatchObject({ status: 400, code: ErrorCodes.data_keys_required, details: { provider: 'dpma' } });
			expect(fetch).not.toHaveBeenCalled();
		}
	});

	it.each([
		['a refused login', () => new Response(fixture('auth_error.xml')), 400, ErrorCodes.patent_provider_key_invalid, { provider: 'dpma' }],
		['no data', () => new Response(fixture('data_not_available.xml')), 404, ErrorCodes.NOT_FOUND, { provider: 'dpma' }],
		['a value the DPMA refused', () => new Response(fixture('patent_info_invalid_input.xml')), 422, ErrorCodes.INVALID_INPUT, { provider: 'dpma' }],
		['too many calls', () => new Response('', { status: 429, headers: { 'Retry-After': '30' } }), 429, ErrorCodes.rate_limit_exceeded, { service: 'dpma', retry_after: 30 }],
		['a 503 with a wait', () => new Response('', { status: 503, headers: { 'Retry-After': '120' } }), 503, ErrorCodes.upstream_unavailable, { service: 'dpma', retry_after: 120 }],
		['a 500', () => new Response('', { status: 500 }), 503, ErrorCodes.upstream_unavailable, { service: 'dpma' }],
		['an answer that is not a record', () => new Response('<html>maintenance</html>'), 502, ErrorCodes.upstream_error, { service: 'dpma' }],
	] as const)('maps %s', async (_name, answer, status, code, details) => {
		const { ctx } = over(answer);
		expect(await failure('get_dpma_register_record', { number: 'E247834666' }, ctx)).toMatchObject({ status, code, details });
	});

	it('refuses a value that is not a number before any call', async () => {
		const { ctx, fetch } = over(() => new Response(''));
		expect(await failure('get_dpma_register_record', { number: 'not a number' }, ctx)).toMatchObject({ status: 422, code: ErrorCodes.INVALID_INPUT });
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('get_dpma_search_syntax', () => {
	it('gives the field codes and the operators with no call', async () => {
		const { ctx, fetch } = over(() => new Response(''));
		const answer = await run('get_dpma_search_syntax', {}, ctx);
		expect(answer.fields).toHaveLength(80);
		expect(answer.fields).toContainEqual({ code: 'TI', name: 'Bezeichnung/Titel', description: 'title / designation', input: 'text' });
		expect(answer.booleanOperators).toEqual(['AND', 'OR', 'NOT', 'UND', 'ODER', 'NICHT']);
		expect(answer.comparisonOperators).toEqual(['=', '>=', '<=', '>', '<']);
		expect(JSON.stringify(answer.examples)).toContain('TI=Elektrofahrzeug');
		expect(fetch).not.toHaveBeenCalled();
	});
});
