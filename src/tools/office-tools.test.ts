/*---------------------------------------------------------------------------------------------
 *  The office tools over a fake host alone (ADR 0019 C2a): what the harness
 *  plugin gets when it registers `officeTools()` and runs a handler over a
 *  ToolContext built from its own ConnectorHost. No environment, no backend,
 *  no network: a recorded OPS upstream behind the host's fetch.
 *--------------------------------------------------------------------------------------------*/

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConnectors, ErrorCodes, evidenceAnchor, evidenceAnchorLabel, evidenceSource, officeTools, ToolError, toolInputJsonSchema, type ToolContext } from '../index.js';
import { createFakeHost } from '../__tests__/fake-host.js';

const FIXED_NOW = Date.UTC(2026, 9, 22, 12, 0, 0);
const fixture = (name: string) => readFileSync(new URL(`../ops/__fixtures__/${name}`, import.meta.url), 'utf8');
const biblioXml = fixture('ep1234567-biblio.xml');
const b1BiblioXml = fixture('ep1234567-b1-biblio.xml');
const b1ClaimsXml = fixture('ep1234567-b1-claims.xml');
/** A two-paragraph English description in the OPS full-text envelope (no recorded fixture holds one). */
const b1DescriptionXml =
	'<?xml version="1.0" encoding="UTF-8"?><ops:world-patent-data xmlns="http://www.epo.org/exchange" xmlns:ops="http://ops.epo.org">' +
	'<ftxt:fulltext-documents xmlns="http://www.epo.org/fulltext" xmlns:ftxt="http://www.epo.org/fulltext"><ftxt:fulltext-document system="ops.epo.org" fulltext-format="text-only">' +
	'<bibliographic-data><publication-reference data-format="docdb"><document-id><country>EP</country><doc-number>1234567</doc-number><kind>B1</kind></document-id></publication-reference></bibliographic-data>' +
	'<description lang="EN"><p>The invention relates to a filling material.</p><p>The composite has an average particle size of 20 to 50 µm.</p></description>' +
	'</ftxt:fulltext-document></ftxt:fulltext-documents></ops:world-patent-data>';

/** The OPS token mint and the recorded EP1234567 documents; everything else is a 404. */
function recordedOps() {
	const urls: string[] = [];
	const recorded: Record<string, string> = {
		'/published-data/publication/docdb/EP.1234567.A2/biblio': biblioXml,
		'/published-data/publication/docdb/EP.1234567.B1/biblio': b1BiblioXml,
		'/published-data/publication/docdb/EP.1234567.B1/abstract': b1BiblioXml,
		'/published-data/publication/docdb/EP.1234567.B1/claims': b1ClaimsXml,
		'/published-data/publication/docdb/EP.1234567.B1/description': b1DescriptionXml,
	};
	const fetch = async (input: string | URL): Promise<Response> => {
		const url = String(input);
		urls.push(url);
		if (url === 'https://ops.epo.org/3.2/auth/accesstoken') {
			return Response.json({ access_token: 'tok-1', expires_in: 1200 });
		}
		const body = Object.entries(recorded).find(([path]) => url.endsWith(path))?.[1];
		if (body !== undefined) {
			return new Response(body, {
				status: 200,
				headers: { 'x-throttling-control': 'idle (search=green:600, retrieval=green:1200)' },
			});
		}
		return new Response('not recorded', { status: 404 });
	};
	return { fetch, urls };
}

function contextOver(fetch: ReturnType<typeof recordedOps>['fetch']): ToolContext {
	return { connectors: createConnectors(createFakeHost({ fetch, now: FIXED_NOW })) };
}

const byName = new Map(officeTools().map((definition) => [definition.name, definition]));

describe('officeTools()', () => {
	it('lists the 39 office tools once each, every one with its credential, title and an object schema', () => {
		const tools = officeTools();
		expect(tools).toHaveLength(39);
		expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
		for (const definition of tools) {
			expect(definition.description.length, definition.name).toBeGreaterThan(20);
			expect(['epoOps', 'usptoOdp', 'semanticScholar', 'mistral', 'none'], definition.name).toContain(definition.access);
			expect(definition.annotations, definition.name).toMatchObject({ readOnlyHint: true, destructiveHint: false });
			expect(definition.annotations?.title.trim().length, definition.name).toBeGreaterThan(0);
			expect(toolInputJsonSchema(definition), definition.name).toMatchObject({ type: 'object' });
		}
	});

	it('keeps the backend tool names, in the backend catalog order', () => {
		expect(officeTools().map((t) => t.name)).toEqual([
			'search_patents', 'get_search_syntax', 'search_register',
			'get_bibliography', 'get_abstract', 'get_claims', 'get_description', 'get_fulltext',
			'get_patent_family', 'get_legal_status', 'get_register_events', 'get_register_biblio', 'get_citations',
			'get_patent_image', 'convert_patent_number', 'get_continuity',
			'get_transactions', 'get_assignments', 'get_foreign_priority', 'get_patent_term_adjustment', 'get_attorney',
			'get_application_documents', 'read_application_document',
			'search_office_action_citations', 'search_enriched_citations',
			'get_patent_summary', 'compare_patents', 'examiner_baseline', 'get_prosecution_timeline', 'get_patent_term',
			'search_uspto_portfolio_by_customer_number',
			'ocr',
			'get_us_grant', 'get_us_application', 'get_citation_stats', 'get_family',
			'search_academic', 'search_npl', 'get_npl_work',
		]);
	});

	it('names the credential each tool spends', () => {
		const access = (name: string) => byName.get(name)?.access;
		expect(access('get_bibliography')).toBe('epoOps');
		expect(access('get_us_grant')).toBe('usptoOdp');
		expect(access('search_academic')).toBe('semanticScholar');
		expect(access('search_npl')).toBe('none');
		expect(access('get_search_syntax')).toBe('none');
		// OCR spends the host's own Mistral key (ADR 0019 C3a).
		expect(access('ocr')).toBe('mistral');
	});

	it('runs a pure tool with no host call at all', async () => {
		const syntax = byName.get('get_search_syntax')!;
		const input = syntax.input.parse({});
		const answer = (await syntax.handler(input, contextOver(async () => new Response('', { status: 500 })))) as {
			provider: string;
		};
		expect(answer.provider).toBe('epo_ops');
	});

	it('get_search_syntax epo_ops states the relations and the rule for a name: `=` or `all`, never `any`', async () => {
		const syntax = byName.get('get_search_syntax')!;
		const answer = (await syntax.handler(
			syntax.input.parse({ provider: 'epo_ops' }),
			contextOver(async () => new Response('', { status: 500 }))
		)) as { summary: string; relations: Record<string, string>; fields: Record<string, string> };
		expect(Object.keys(answer.relations)).toEqual(['=', 'all', 'any']);
		expect(answer.relations.all).toContain('ALL the words');
		expect(answer.relations.any).toContain('ANY ONE of the words');
		expect(answer.relations.any).toContain('Never use `any` on a name (pa, in, ia)');
		expect(answer.relations.any).toContain('Inc, Labs, Co, Ltd');
		expect(answer.summary).toContain('For a name (pa, in, ia) use `=` or `all`, never `any`.');
		expect(answer.fields.ia).toBe('inventor or applicant');
	});

	it('runs get_bibliography end to end over the fake host: token mint, OPS read, the navigation reference', async () => {
		const upstream = recordedOps();
		const ctx = contextOver(upstream.fetch);
		const biblio = byName.get('get_bibliography')!;
		const input = biblio.input.parse({ patent_number: 'EP1234567A2' });
		const answer = (await biblio.handler(input, ctx)) as Record<string, unknown>;
		expect(answer).toMatchObject({
			docId: 'EP1234567.A2',
			title: 'Filling material based on particulate composite',
			documentReference: { publicationNumber: 'EP1234567A2', section: 'bibliography' },
		});
		expect(upstream.urls).toEqual([
			'https://ops.epo.org/3.2/auth/accesstoken',
			'https://ops.epo.org/3.2/rest-services/published-data/publication/docdb/EP.1234567.A2/biblio',
		]);
	});

	it('answers US claims not_configured on a host without the US full-text capability', async () => {
		const claims = byName.get('get_claims')!;
		const input = claims.input.parse({ patent_number: 'US10765880B2' });
		const failure = await claims.handler(input, contextOver(async () => new Response('', { status: 500 }))).catch((e) => e);
		expect(failure).toBeInstanceOf(ToolError);
		expect(failure).toMatchObject({
			status: 404,
			code: ErrorCodes.FULLTEXT_UNAVAILABLE,
			// The paid route rides under details, so a harness acts on the field (ADR 0014).
			details: { reason: 'not_configured', paidRoute: { tool: 'get_claims', mcpTool: 'mcp__flowleap__get_claims' } },
		});
	});
});

/**
 * The passage tools print the evidence anchors the IDE prints (S5 D0.2): the
 * `anchor` beside each section and each claim, and nothing else — a result does
 * not repeat its passages; a host's ledger derives its record (`evidenceSource`)
 * from the result's own text, `documentReference` and language, so its anchors
 * equal the printed ones. The expected anchors are what the IDE's
 * `evidenceAnchor` answers for the same references; the label is the IDE's.
 */
describe('evidence anchors on the passage tools', () => {
	const run = async <T,>(name: string, args: Record<string, unknown>): Promise<T> => {
		const definition = byName.get(name)!;
		return (await definition.handler(definition.input.parse(args), contextOver(recordedOps().fetch))) as T;
	};

	it('get_claims: one anchor per claim and the section anchor at the top, no repeated text', async () => {
		const claims = await run<{
			docId: string; language: string; anchor?: string; sources?: unknown;
			claims: { number: string; text: string; anchor?: string; documentReference: { publicationNumber: string; section: 'claims'; claimNumber?: string } }[];
		}>('get_claims', { patent_number: 'EP1234567B1' });
		expect([claims.docId, claims.language, claims.anchor, claims.claims.length]).toEqual(['EP1234567B1', 'en', 'EP1234567B1:claims:en', 26]);
		expect(claims.claims[3]).toEqual({
			number: '4',
			text: expect.stringMatching(/^4\. Composition according to Claim 3/),
			documentReference: { publicationNumber: 'EP1234567B1', section: 'claims', claimNumber: '4' },
			anchor: 'EP1234567B1:claims:4:en',
		});
		expect(evidenceAnchorLabel(claims.claims[3].anchor!)).toBe('[source anchor: EP1234567B1:claims:4:en]');
		// Every claim's anchor is the IDE's function over its own reference and the returned language.
		for (const claim of claims.claims) expect(claim.anchor).toBe(evidenceAnchor(claim.documentReference, claims.language));
		// The passages are not repeated: no `sources` field (a host's ledger builds its
		// records from the claims themselves, and they carry the same anchors).
		expect(claims).not.toHaveProperty('sources');
		expect(evidenceSource(claims.claims[3].documentReference, claims.claims[3].text, claims.language)).toMatchObject({
			anchor: claims.claims[3].anchor,
			text: claims.claims[3].text,
			retrieval: 'returned',
		});
	});

	it('get_description: the section anchor with the returned language', async () => {
		const description = await run<{ docId: string; description: string; language: string; anchor?: string; sources?: unknown }>(
			'get_description', { patent_number: 'EP1234567B1' });
		expect([description.docId, description.language, description.anchor]).toEqual(['EP1234567B1', 'en', 'EP1234567B1:description:en']);
		expect(description.description).toBe('The invention relates to a filling material.\n\nThe composite has an average particle size of 20 to 50 µm.');
		expect(description).not.toHaveProperty('sources');
	});

	it('get_abstract: the abstract anchor with the returned language, as the harness recorder derives it', async () => {
		// The IDE prints no abstract anchor (it cites the abstract under the bibliography),
		// so the harness recorder's rule is the one to match: `<pub>:abstract:<lang>`.
		const abstract = await run<{ docId: string; lang: string | null; abstract: string; anchor?: string; sources?: unknown }>(
			'get_abstract', { patent_number: 'EP1234567B1' });
		expect([abstract.docId, abstract.lang, abstract.anchor]).toEqual(['EP1234567B1', 'de', 'EP1234567B1:abstract:de']);
		expect(abstract.abstract).toMatch(/^\[0001\]\s+Partikuläres Kompositmaterial/);
		expect(abstract).not.toHaveProperty('sources');
	});

	it('get_bibliography: the bibliography anchor the IDE cites the abstract under, no language', async () => {
		const biblio = await run<{ docId: string; abstract: string | null; anchor?: string; sources?: unknown; documentReference: unknown }>(
			'get_bibliography', { patent_number: 'EP1234567B1' });
		expect([biblio.docId, biblio.anchor, biblio.documentReference]).toEqual(['EP1234567.B1', 'EP1234567B1:bibliography', { publicationNumber: 'EP1234567B1', section: 'bibliography' }]);
		expect(biblio).not.toHaveProperty('sources');
	});
});

/**
 * get_patent_summary over the recorded EP2110298 answers (biblio, legal status,
 * family): the legal-status part is compact (AGENTS.md "Answer size").
 */
describe('get_patent_summary answer size', () => {
	const recorded: Array<[string, string]> = [
		['/legal/', fixture('ep2110298-legal.xml')],
		['/biblio', fixture('ep2110298a3-biblio.xml')],
		['/equivalents', fixture('ep1000000-equivalents.xml')],
		['/family/', fixture('family-ep2110298.xml')],
	];
	const fetch = async (input: string | URL): Promise<Response> => {
		const url = String(input);
		if (url === 'https://ops.epo.org/3.2/auth/accesstoken') return Response.json({ access_token: 'tok-1', expires_in: 1200 });
		const body = recorded.find(([part]) => url.includes(part))?.[1];
		return body === undefined ? new Response('not recorded', { status: 404 }) : new Response(body, { status: 200 });
	};

	it('answers the in-force summary and the newest 10 legal events, in less than 10 KB', async () => {
		const summary = byName.get('get_patent_summary')!;
		const answer = (await summary.handler(summary.input.parse({ patent_number: 'EP2110298' }), contextOver(fetch))) as {
			bibliography: unknown;
			family: unknown;
			term: unknown;
			errors?: unknown;
			legalStatus: {
				events: unknown[];
				eventsTotal: number;
				eventsReturned: number;
				designatedStates: string[];
				hint: string;
				inForceSummary: {
					granted: boolean;
					grantDate: string;
					counts: Record<string, number>;
					states: unknown[];
					statesWithoutEvents: string[];
					caveat: string;
				};
			};
		};
		expect(answer.errors).toBeUndefined();
		expect(answer.bibliography).toBeTruthy();
		expect(answer.family).toBeTruthy();
		expect(answer.term).toBeTruthy();
		expect(answer.legalStatus).toMatchObject({ eventsTotal: 25, eventsReturned: 10 });
		expect(answer.legalStatus.events).toHaveLength(10);
		expect(answer.legalStatus.designatedStates).toHaveLength(35);
		expect(answer.legalStatus.hint).toContain('get_legal_status');
		expect(answer.legalStatus.inForceSummary).toMatchObject({
			granted: true,
			grantDate: '2014-08-06',
			counts: { lapsed: 8, unknown: 30 },
		});
		expect(answer.legalStatus.inForceSummary.states).toHaveLength(8);
		expect(answer.legalStatus.inForceSummary.statesWithoutEvents).toHaveLength(30);
		expect(answer.legalStatus.inForceSummary.caveat).toContain('not proof that a right is in force');
		expect(Buffer.byteLength(JSON.stringify(answer))).toBeLessThan(10_000);
	});

	it('get_legal_status gives the same in-force summary with the events', async () => {
		const legal = byName.get('get_legal_status')!;
		const answer = (await legal.handler(legal.input.parse({ patent_number: 'EP2110298' }), contextOver(fetch))) as {
			eventsTotal: number;
			inForceSummary: { filingDate: string; expiryDate: string; states: Array<{ state: string; status: string }> };
		};
		expect(answer.eventsTotal).toBe(25);
		expect(answer.inForceSummary).toMatchObject({ filingDate: '2009-01-19', expiryDate: '2029-01-19' });
		expect(answer.inForceSummary.states.filter((row) => row.status === 'lapsed').map((row) => row.state).sort()).toEqual(
			['DE', 'ES', 'FR', 'GB', 'GR', 'NL', 'NO', 'PT'],
		);
	});
});

/**
 * search_register when the EP Register search does not answer: one upstream
 * call, no retry, and a typed 504 with a hint that needs only `query` and `range`.
 */
describe('search_register timeout', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('answers 504 upstream_timeout after 25 seconds, with retryable and a hint to make the search smaller', async () => {
		vi.useFakeTimers();
		const searches: string[] = [];
		const fetch = (input: string | URL, init?: RequestInit): Promise<Response> => {
			const url = String(input);
			if (url === 'https://ops.epo.org/3.2/auth/accesstoken') {
				return Promise.resolve(Response.json({ access_token: 'tok-1', expires_in: 1200 }));
			}
			searches.push(url);
			// OPS does not answer: the promise ends only when the attempt is aborted.
			return new Promise((_, reject) => {
				init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
			});
		};
		const ctx: ToolContext = { connectors: createConnectors(createFakeHost({ fetch })) };
		const search = byName.get('search_register')!;
		const outcome = search.handler(search.input.parse({ query: 'op=stihl and pa=husqvarna' }), ctx).catch((error) => error);

		// At 24 seconds the search is still open: the 20 s default of a request does not apply.
		await vi.advanceTimersByTimeAsync(24_000);
		expect(searches).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1_500);
		const failure = await outcome;

		expect(failure).toBeInstanceOf(ToolError);
		expect(failure).toMatchObject({
			status: 504,
			code: ErrorCodes.upstream_timeout,
			details: { service: 'EPO OPS', retryable: true, timeout_seconds: 25, query: 'op=stihl and pa=husqvarna', range: '1-25' },
		});
		expect(failure.code).toBe('upstream_timeout');
		expect(failure.message).toContain('did not answer in 25 seconds');
		// The hint uses the two inputs that every published schema of the tool has.
		expect(failure.details.hint).toContain('range "1-5"');
		expect(failure.details.hint).toContain('pa=<name>');
		expect(failure.details.hint).toContain('pd>=');
		// A slow search is not sent again: one upstream call for the request.
		expect(searches).toHaveLength(1);
	});

	it('a range of 5 rows or fewer gets no smaller range in the hint', async () => {
		const { registerSearchTimeout } = await import('./office-tools.js');
		const failure = registerSearchTimeout('op=stihl', '1-5', 25_000);
		expect((failure.details as { hint: string }).hint).not.toContain('Ask for fewer rows');
		expect((failure.details as { hint: string }).hint).toContain('Make the query narrower');
	});

	it('a failure that is not a timeout keeps its code: 503 upstream_unavailable', async () => {
		const fetch = async (input: string | URL): Promise<Response> =>
			String(input) === 'https://ops.epo.org/3.2/auth/accesstoken'
				? Response.json({ access_token: 'tok-1', expires_in: 1200 })
				: new Response('bad gateway', { status: 502 });
		const ctx: ToolContext = {
			connectors: createConnectors(createFakeHost({ fetch, now: FIXED_NOW, settings: { opsMaxSingleSleepMs: 1 } })),
		};
		const search = byName.get('search_register')!;
		const failure = await search.handler(search.input.parse({ query: 'op=stihl' }), ctx).catch((error) => error);
		expect(failure).toMatchObject({ status: 503, code: ErrorCodes.upstream_unavailable });
	});
});
