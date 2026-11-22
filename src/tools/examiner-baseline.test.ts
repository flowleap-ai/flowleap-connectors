/*---------------------------------------------------------------------------------------------
 *  examiner_baseline (#548): the pure assembly and the walk's failure rules.
 *
 *  The fixture is the EP2110298B1 family as the sibling tools answered it on
 *  2026-10-05 (live EPO OPS + USPTO ODP), trimmed to the fields the walk reads:
 *  the representatives block, each publication's citedReferences, the grant's
 *  applicationNumberText and the enriched-citation rows. The same run printed
 *  the matrix the flowleap-cli verb printed (cli#127): 57 documents, one gap.
 *--------------------------------------------------------------------------------------------*/

import { readFileSync } from 'node:fs';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { createFakeHost } from '../__tests__/fake-host.js';
import { DataKeysRequiredError, LiveDataBudgetExhaustedError, RateLimitError, TrialDataBudgetExhaustedError } from '../errors.js';
import { getCacheKey } from '../cache-key.js';
import { createConnectors, officeTools } from '../index.js';
import { NPL_RESOLVE_SHAPE_VERSION } from '../npl-resolve/index.js';
import { OPS_RESPONSE_SHAPE_VERSION } from '../ops/types.js';
import type { ToolContext } from './definition.js';
import {
	EXAMINER_BASELINE_BUDGET_MS,
	EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT,
	EXAMINER_BASELINE_DEFAULT_LIMIT,
	EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT,
	EXAMINER_BASELINE_GRACE_MS,
	EXAMINER_BASELINE_SHAPE_VERSION,
	EXAMINER_BASELINE_US_ENRICHED_CAP,
	assembleBaseline,
	examinerBaselineTool,
	attachNplWorks,
	callShare,
	collectBaseline,
	isTransientFailure,
	limitAnswer,
	docKey,
	usGrantNumber,
	type Baseline,
	type Collected,
	type ToolRunner,
} from './examiner-baseline.js';
import { ToolError } from './shared.js';

function fixture(): Collected {
	return JSON.parse(
		readFileSync(new URL('./__fixtures__/examiner-baseline-ep2110298b1.collected.json', import.meta.url), 'utf8')
	) as Collected;
}

const CTX: ToolContext = { connectors: createConnectors(createFakeHost()) };

describe('assembleBaseline — EP2110298B1 family', () => {
	it('computes the members walked, the matrix and the gap rows from the office records', () => {
		const baseline = assembleBaseline(fixture());

		expect({
			publication: baseline.publication,
			offices: baseline.offices,
			dedupe: baseline.dedupe,
			membersWalked: baseline.membersWalked,
			matrix: baseline.documents.map((d) => [
				d.document,
				Object.fromEntries(Object.entries(d.cells).map(([office, cell]) => [office, cell.text])),
			]),
			gaps: baseline.gaps,
		}).toStrictEqual({
			publication: 'EP2110298B1',
			offices: ['EP', 'US'],
			dedupe: 'docdb-number',
			membersWalked: [
				{
					office: 'EP',
					representativePublication: 'EP2110298B1',
					docdbApplication: 'EP09250131 (A)',
					publications: [
						{ publication: 'EP2110298A2', status: 'read', citedCount: 1, examinerCount: 0, applicantCount: 1 },
						{ publication: 'EP2110298A3', status: 'read', citedCount: 5, examinerCount: 4, applicantCount: 1 },
						{ publication: 'EP2110298B1', status: 'no_citation_record', citedCount: 0, examinerCount: 0, applicantCount: 0 },
					],
				},
				{
					office: 'US',
					representativePublication: 'US7722129B2',
					docdbApplication: 'US10374408 (A)',
					publications: [
						{ publication: 'US2009261648A1', status: 'read', citedCount: 46, examinerCount: 0, applicantCount: 46 },
						{ publication: 'US7722129B2', status: 'read', citedCount: 49, examinerCount: 5, applicantCount: 44 },
					],
					usptoEnriched: { applicationNumber: '12103744', status: 'read', rows: 4, total: 4, unidentifiedRows: 1 },
				},
				{
					office: 'US',
					representativePublication: 'US8056987B2',
					docdbApplication: 'US75653110 (A)',
					publications: [
						{ publication: 'US2010194184A1', status: 'read', citedCount: 46, examinerCount: 0, applicantCount: 46 },
						{ publication: 'US8056987B2', status: 'read', citedCount: 50, examinerCount: 6, applicantCount: 44 },
					],
					usptoEnriched: { applicationNumber: '12756531', status: 'no_citation_record', rows: 0, total: 0, unidentifiedRows: 0 },
				},
			],
			matrix: [
				// Any examiner citation first …
				['US2003089146', { US: 'examiner' }],
				['US2004046353', { US: 'examiner' }],
				['US2007052285', { EP: 'X cl. 5, A cl. 1,9', US: 'applicant' }],
				['US2007052286', { US: 'X cl. 1 (US OA 2009-08-18)' }],
				['US2009121538', { US: 'examiner' }],
				['US4763957', { EP: 'X cl. 13, A cl. 1,5,9', US: 'applicant' }],
				['US4964287', { EP: 'X cl. 1-3,5,7,8, A cl. 9', US: 'applicant' }],
				['US5135330', { EP: 'X cl. 1-5, A cl. 9,13', US: 'X cl. 1-4,6,8,11-21 (US OA 2009-08-18)' }],
				['US5385360', { US: 'X cl. 10 (US OA 2009-08-18)' }],
				['US5875662', { US: 'examiner' }],
				['US6761417', { US: 'examiner' }],
				['US7530645', { US: 'examiner' }],
				['US7562943', { US: 'examiner' }],
				['US7665928', { US: 'examiner' }],
				// … then category-only (an applicant citation the search report categorised) …
				['EP1602570', { EP: 'X cl. 13, A cl. 1,5,9 [applicant]' }],
				// … then the rest, alphabetical.
				['FR983137', { US: 'applicant' }],
				['FR995747', { US: 'applicant' }],
				['GB658726', { US: 'applicant' }],
				['IT463954', { US: 'applicant' }],
				['US2002026816', { US: 'applicant' }],
				['US2007145814', { US: 'applicant' }],
				['US2630020', { US: 'applicant' }],
				['US331805', { US: 'applicant' }],
				['US3610659', { US: 'applicant' }],
				['US4033627', { US: 'applicant' }],
				['US4079958', { US: 'applicant' }],
				['US4114409', { US: 'applicant' }],
				['US4400038', { US: 'applicant' }],
				['US4573925', { US: 'applicant' }],
				['US4724692', { US: 'applicant' }],
				['US4789206', { US: 'applicant' }],
				['US4805941', { US: 'applicant' }],
				['US4906053', { US: 'applicant' }],
				['US5005390', { US: 'applicant' }],
				['US5118125', { US: 'applicant' }],
				['US5121973', { US: 'applicant' }],
				['US5165762', { US: 'applicant' }],
				['US5238259', { US: 'applicant' }],
				['US5337587', { US: 'applicant' }],
				['US5364115', { US: 'applicant' }],
				['US5383716', { US: 'applicant' }],
				['US5516131', { US: 'applicant' }],
				['US5567020', { US: 'applicant' }],
				['US5576020', { US: 'applicant' }],
				['US5653511', { US: 'applicant' }],
				['US5653512', { US: 'applicant' }],
				['US5673925', { US: 'applicant' }],
				['US5961186', { US: 'applicant' }],
				['US5961188', { US: 'applicant' }],
				['US6089675', { US: 'applicant' }],
				['US6241322', { US: 'applicant' }],
				['US6260931', { US: 'applicant' }],
				['US6296322', { US: 'applicant' }],
				['US6386643', { US: 'applicant' }],
				['US6454363', { US: 'applicant' }],
				['US6742849', { US: 'applicant' }],
				['US7000995', { US: 'applicant' }],
			],
			gaps: [
				{
					office: 'US',
					member: 'US8056987B2',
					source: 'uspto_enriched',
					reason: 'no_citation_record',
					message: 'no USPTO enriched-citation record for US8056987B2 (application 12756531)',
				},
			],
		});
	});

	it('keeps the citation behind a cell verbatim, with the per-category claims beside it', () => {
		const ep1602570 = assembleBaseline(fixture()).documents.find((d) => d.document === 'EP1602570');

		expect(ep1602570).toStrictEqual({
			document: 'EP1602570',
			kinds: ['A1'],
			familyId: null,
			cells: {
				EP: {
					text: 'X cl. 13, A cl. 1,5,9 [applicant]',
					citations: [
						{
							source: 'ops_biblio',
							citing: 'EP2110298A3',
							citedBy: 'applicant',
							category: 'X,A',
							relevantClaims: '13',
							categoryClaims: [
								{ category: 'X', claims: '13' },
								{ category: 'A', claims: '1,5,9' },
							],
						},
					],
				},
			},
		});
	});

	it('names every failed or missing record as a gap, never as an empty column', () => {
		const collected = fixture();
		collected.biblio.US2009261648A1 = { ok: false, error: { status: 404, code: 'NOT_FOUND', message: 'not found' } };
		collected.biblio.US7722129B2 = { ok: true, data: {} };
		collected.usGrants.US8056987B2 = { ok: false, error: { status: 503, code: 'upstream_unavailable', message: 'down' } };

		expect(assembleBaseline(collected).gaps).toStrictEqual([
			{
				office: 'US',
				member: 'US7722129B2',
				source: 'ops_biblio',
				reason: 'read_failed',
				message: 'could not read citations from US (US2009261648A1): 404 NOT_FOUND',
			},
			{
				office: 'US',
				member: 'US7722129B2',
				source: 'ops_biblio',
				reason: 'no_citation_record',
				message: 'no citation record from US (US7722129B2)',
			},
			{
				office: 'US',
				member: 'US8056987B2',
				source: 'uspto_enriched',
				reason: 'not_resolved',
				message: 'US application number not resolved for US8056987B2: 503 upstream_unavailable',
			},
		]);
	});
});

describe('collectBaseline — which failures become gaps', () => {
	const family = {
		representatives: {
			members: [{ application: 'EP1 (A)', representativePublication: 'EP1B1', publications: ['EP1A1', 'EP1B1'] }],
		},
	};

	function runner(biblioFailure: unknown): ToolRunner {
		return async (name, input) => {
			if (name === 'get_family') {
				return family;
			}
			if (input.patent_number === 'EP1A1') {
				throw biblioFailure;
			}
			return { citedReferences: [] };
		};
	}

	it('keeps a per-document 404, 422 or 5xx as a read failure', async () => {
		const outcomes = [];
		for (const error of [
			new ToolError(404, 'NOT_FOUND', 'no such document'),
			new ToolError(422, 'INVALID_INPUT', 'bad number'),
			new ToolError(502, 'INTERNAL_ERROR', 'office down'),
		]) {
			outcomes.push((await collectBaseline('EP1B1', runner(error), CTX)).biblio.EP1A1);
		}

		expect(outcomes).toStrictEqual([
			{ ok: false, error: { status: 404, code: 'NOT_FOUND', message: 'no such document' } },
			{ ok: false, error: { status: 422, code: 'INVALID_INPUT', message: 'bad number' } },
			{ ok: false, error: { status: 502, code: 'INTERNAL_ERROR', message: 'office down' } },
		]);
	});

	it('reads every cited reference of a publication (view full), not the page of a chat answer', async () => {
		const inputs: Array<Record<string, unknown>> = [];
		const run: ToolRunner = async (name, input) => {
			if (name === 'get_family') return family;
			inputs.push(input);
			return { citedReferences: [] };
		};
		await collectBaseline('EP1B1', run, CTX);
		expect(inputs.length).toBeGreaterThan(0);
		expect(inputs.every((input) => input.view === 'full')).toBe(true);
	});

	it('stops the walk on a key gate, sign-in or plan failure', async () => {
		const stopped = [];
		for (const error of [
			new DataKeysRequiredError('epo'),
			new ToolError(401, 'unauthorized', 'sign in'),
			new ToolError(402, 'subscription_required', 'plan'),
		]) {
			stopped.push(await collectBaseline('EP1B1', runner(error), CTX).then(() => 'walked', (e: unknown) => e === error));
		}

		expect(stopped).toStrictEqual([true, true, true]);
	});

	it('an office 429 ends every read and answers a partial Baseline, never the 429', async () => {
		const members = ['EP1B1', 'EP2B1', 'EP3B1', 'EP4B1', 'EP5B1', 'EP6B1'];
		const big = {
			representatives: {
				members: members.map((m) => ({ application: `${m} (A)`, representativePublication: m, publications: [`${m.slice(0, 3)}A1`, m] })),
			},
		};
		const calls: string[] = [];
		for (const error of [new ToolError(429, 'RATE_LIMITED', 'API error: 429'), new RateLimitError('USPTO ODP', 30)]) {
			calls.length = 0;
			const run: ToolRunner = async (name, input) => {
				if (name === 'get_family') {
					return big;
				}
				calls.push(String(input.patent_number));
				await Promise.resolve();
				if (input.patent_number === 'EP1A1') {
					throw error;
				}
				return { citedReferences: [] };
			};
			const collected = await collectBaseline('EP1B1', run, CTX);
			expect(collected.coverage).toMatchObject({ complete: false, reason: 'upstream_rate_limit' });
			// The four first reads were in flight; after the 429 no read starts anywhere.
			expect(calls).toHaveLength(4);
			expect(collected.biblio.EP1A1).toMatchObject({ ok: false, error: { status: 429, code: 'RATE_LIMITED' } });
			const baseline = assembleBaseline(collected);
			expect(baseline.gaps.filter((g) => g.reason === 'not_walked').length).toBe(6);
			expect(baseline.gaps[0].message).toMatch(/an office rate limit stopped the walk/);
		}
	});
});

describe('collectBaseline — the time budget', () => {
	// Six members; the requested document is the fifth in family order.
	const members = ['EP1B1', 'EP2B1', 'EP3B1', 'EP4B1', 'EP5B1', 'EP6B1'];
	const family = {
		representatives: {
			members: members.map((m) => ({ application: `${m} (A)`, representativePublication: m, publications: [m] })),
		},
	};
	// Every bibliography read takes 20 s of host time.
	const slowRunner: ToolRunner = async (name) => {
		if (name === 'get_family') {
			return family;
		}
		await Promise.resolve();
		vi.setSystemTime(Date.now() + 20_000);
		return { citedReferences: [] };
	};

	afterEach(() => {
		vi.useRealTimers();
	});

	it('starts no member after the budget, walks the requested member first, and names the rest as not_walked gaps', async () => {
		vi.useFakeTimers({ now: Date.UTC(2026, 10, 21, 12, 0, 0), toFake: ['Date'] });
		const collected = await collectBaseline('EP5B1', slowRunner, CTX, 30_000);

		expect(collected.coverage).toStrictEqual({
			complete: false,
			membersTotal: 6,
			membersWalked: 4,
			budgetMs: 30_000,
			reason: 'time_budget',
		});
		expect(collected.walked?.[0]).toBe('EP5B1');
		const baseline = assembleBaseline(collected);
		expect(baseline.coverage).toStrictEqual(collected.coverage);
		expect(baseline.membersWalked.map((m) => m.representativePublication)).toContain('EP5B1');
		expect(baseline.membersWalked).toHaveLength(4);
		const notWalked = baseline.gaps.filter((g) => g.reason === 'not_walked');
		// Four workers start at once (EP5 first, then EP1–EP3); after that round the budget is spent.
		expect(collected.walked).toStrictEqual(['EP5B1', 'EP1B1', 'EP2B1', 'EP3B1']);
		expect(notWalked.map((g) => g.member)).toStrictEqual(['EP4B1', 'EP6B1']);
		expect(notWalked[0].message).toMatch(/time budget ran out after 4 of 6 family members/);
	});

	it('reports a complete walk when the budget is enough', async () => {
		vi.useFakeTimers({ now: Date.UTC(2026, 10, 21, 12, 0, 0), toFake: ['Date'] });
		const collected = await collectBaseline('EP5B1', slowRunner, CTX, 10 * 60_000);
		expect(collected.coverage).toStrictEqual({ complete: true, membersTotal: 6, membersWalked: 6, budgetMs: 600_000 });
		expect(assembleBaseline(collected).gaps.filter((g) => g.reason === 'not_walked')).toHaveLength(0);
	});

	it('starts no read after the budget, even inside a member: a member cut short is not walked', async () => {
		vi.useFakeTimers({ now: Date.UTC(2026, 10, 21, 12, 0, 0), toFake: ['Date'] });
		const long = {
			representatives: {
				members: [{ application: 'EP9 (A)', representativePublication: 'EP9B1', publications: ['EP9A1', 'EP9A2', 'EP9A3', 'EP9B1'] }],
			},
		};
		const reads: string[] = [];
		const run: ToolRunner = async (name, input) => {
			if (name === 'get_family') {
				return long;
			}
			reads.push(String(input.patent_number));
			await Promise.resolve();
			vi.setSystemTime(Date.now() + 20_000);
			return { citedReferences: [] };
		};
		const collected = await collectBaseline('EP9B1', run, CTX, 30_000);
		// 0 s and 20 s start; at 40 s the budget is spent, so EP9A3 and EP9B1 are never read.
		expect(reads).toStrictEqual(['EP9A1', 'EP9A2']);
		expect(collected.coverage).toMatchObject({ complete: false, membersWalked: 0, reason: 'time_budget' });
		expect(assembleBaseline(collected).gaps.map((g) => g.reason)).toStrictEqual(['not_walked']);
	});

	it('reads the USPTO enriched citations for the first 10 US grants only, the requested one first', async () => {
		const grants = Array.from({ length: 12 }, (_, i) => `US${8000000 + i}B2`);
		const us = {
			representatives: {
				members: grants.map((g) => ({ application: `${g} (A)`, representativePublication: g, publications: [g] })),
			},
		};
		const grantReads: string[] = [];
		const run: ToolRunner = async (name, input) => {
			if (name === 'get_family') {
				return us;
			}
			if (name === 'get_us_grant') {
				grantReads.push(String(input.patent_number));
				return { applicationNumberText: `12${String(input.patent_number).slice(3, 9)}` };
			}
			if (name === 'search_office_action_citations') {
				return { total: 0, citations: [] };
			}
			return { citedReferences: [] };
		};
		const collected = await collectBaseline('US8000011B2', run, CTX);
		expect(grantReads).toHaveLength(EXAMINER_BASELINE_US_ENRICHED_CAP);
		expect(grantReads[0]).toBe('8000011');
		expect(collected.capped).toHaveLength(2);
		expect(collected.coverage).toMatchObject({ complete: true });
		const capped = assembleBaseline(collected).gaps.filter((g) => g.reason === 'capped');
		expect(capped).toHaveLength(2);
		expect(capped[0]).toMatchObject({ source: 'uspto_enriched' });
		expect(capped[0].message).toMatch(/one call reads them for 10 US grants/);
	});

	it('never caches a partial Baseline', async () => {
		vi.useFakeTimers({ now: Date.UTC(2026, 10, 21, 12, 0, 0), toFake: ['Date'] });
		const host = createFakeHost();
		const ctx: ToolContext = { connectors: createConnectors(host) };
		// Each read takes 15 s: the budget reads the first round of four, never the last two.
		const runner: ToolRunner = async (name) => {
			if (name === 'get_family') {
				return family;
			}
			await Promise.resolve();
			vi.setSystemTime(Date.now() + 15_000);
			return { citedReferences: [] };
		};
		const tool = examinerBaselineTool(runner);
		const baseline = (await tool.handler(tool.input.parse({ publication: 'EP5B1' }), ctx)) as Baseline;

		expect(baseline.coverage).toMatchObject({ complete: false, membersTotal: 6, budgetMs: EXAMINER_BASELINE_BUDGET_MS });
		expect([...host.store.keys()].filter((k) => k.includes('examiner-baseline'))).toHaveLength(0);
	});
});

describe('number helpers', () => {
	it('meets the OPS and USPTO spellings of one document on one key, and resolves only US grants', () => {
		expect({
			keys: ['US2007052285', 'US 2007/0052285', 'US20070052285', 'US5,135,330', 'EP1602570A1', 'US7722129B2', 'WO2020123456'].map(docKey),
			grants: ['US7722129B2', 'US6241322B1', 'US2009261648A1', 'EP2110298B1'].map(usGrantNumber),
		}).toStrictEqual({
			keys: ['US2007052285', 'US2007052285', 'US2007052285', 'US5135330', 'EP1602570', 'US7722129', 'WO2020123456'],
			grants: ['7722129', '6241322', null, null],
		});
	});
});

describe('attachNplWorks — cited NPL rows gain their OpenAlex record', () => {
	const NPL = 'CONG L. ET AL: "MULTIPLEX GENOME ENGINEERING USING CRISPR/CAS SYSTEMS", SCIENCE, 2013 (2013-02-15)';

	function withNplRow(): Collected {
		const collected = fixture();
		const read = collected.biblio['EP2110298A3'];
		if (!read.ok) throw new Error('fixture: EP2110298A3 must be a read');
		const data = read.data as { citedReferences: unknown[] };
		data.citedReferences.push(
			{ docId: '', citedBy: 'examiner', npl: NPL, category: 'X', relevantClaims: '1' },
			{ docId: '', citedBy: 'examiner', npl: 'UNREACHABLE STANDARD TS 38.331', category: 'A' }
		);
		return collected;
	}

	it('attaches nplWork through get_npl_work and keeps a failed lookup as a row status', async () => {
		const calls: string[] = [];
		const run: ToolRunner = async (name, input) => {
			calls.push(name);
			const reference = (input as { reference: string }).reference;
			if (reference.startsWith('UNREACHABLE')) {
				throw new ToolError(503, 'upstream_unavailable', 'OpenAlex is down');
			}
			return {
				reference,
				parsed: { doi: null, openalexId: null, title: 'MULTIPLEX GENOME ENGINEERING USING CRISPR/CAS SYSTEMS', year: 2013, xpNumber: null },
				status: 'matched',
				method: 'title',
				confidence: 1,
				work: {
					id: 'W2064815984', doi: '10.1126/science.1231143', title: 'Multiplex Genome Engineering Using CRISPR/Cas Systems',
					abstract: 'Functional elucidation…', publicationDate: '2013-01-03', type: 'article', citedByCount: 1,
					isOpenAccess: false, openAccessUrl: null, authors: [], source: 'Science', concepts: [],
				},
				candidates: [],
			};
		};

		const baseline = await attachNplWorks(assembleBaseline(withNplRow()), run, CTX);

		expect(calls).toStrictEqual(['get_npl_work', 'get_npl_work']);
		const cong = baseline.documents.find((d) => d.npl === NPL);
		expect(cong?.nplWork).toMatchObject({ status: 'matched', method: 'title', work: { openalexId: 'W2064815984', doi: '10.1126/science.1231143' } });
		const standard = baseline.documents.find((d) => d.npl?.startsWith('UNREACHABLE'));
		expect(standard?.nplWork).toMatchObject({ status: 'lookup_failed', error: 'upstream_unavailable', work: null });
		// Patent rows are untouched.
		expect(baseline.documents.filter((d) => !d.npl).every((d) => d.nplWork === undefined)).toBe(true);
		expect(baseline.nplResolution).toStrictEqual({ references: 2, matched: 1, candidates: 0, notFound: 0, failed: 1, skipped: 0 });
	});

	it('reports zero references and calls nothing for a family with no NPL', async () => {
		const run: ToolRunner = async () => {
			throw new Error('no lookup expected');
		};
		const baseline = await attachNplWorks(assembleBaseline(fixture()), run, CTX);
		expect(baseline.nplResolution).toStrictEqual({ references: 0, matched: 0, candidates: 0, notFound: 0, failed: 0, skipped: 0 });
	});
});

/**
 * The tool over a fake host (#180): the walk runs the sibling office tools in
 * process, on the host's own OPS and ODP keys. The family and the EP2110298A3
 * search report are recorded OPS answers; the other publications answer a
 * bibliography without a citation block, and ODP resolves each US grant and
 * answers one enriched row for US7722129B2.
 */
describe('examiner_baseline over a fake host', () => {
	const recorded = (name: string) => readFileSync(new URL(`../ops/__fixtures__/${name}`, import.meta.url), 'utf8');
	const emptyBiblio = (country: string, number: string, kind: string) =>
		'<?xml version="1.0" encoding="UTF-8"?><ops:world-patent-data xmlns="http://www.epo.org/exchange" xmlns:ops="http://ops.epo.org">' +
		`<exchange-documents><exchange-document system="ops.epo.org" country="${country}" doc-number="${number}" kind="${kind}">` +
		'<bibliographic-data><invention-title lang="en">Test</invention-title></bibliographic-data>' +
		'</exchange-document></exchange-documents></ops:world-patent-data>';
	const applications: Record<string, string> = { '7722129': '12103744', '8056987': '12756531' };
	const enrichedRow = {
		id: 'r1',
		patentApplicationNumber: '12103744',
		citedDocumentIdentifier: 'US 5135330 A',
		countryCode: 'US',
		citationCategoryCode: 'X',
		relatedClaimNumberText: '1',
		examinerCitedReferenceIndicator: true,
		applicantCitedExaminerReferenceIndicator: false,
		nplIndicator: false,
		officeActionDate: '2009-05-01T00:00:00',
		officeActionCategory: 'CTNF',
	};

	function upstream() {
		const urls: string[] = [];
		const fetch = async (input: string | URL, init?: RequestInit): Promise<Response> => {
			const url = String(input);
			urls.push(url);
			const headers = { 'x-throttling-control': 'idle (search=green:600, retrieval=green:1200, inpadoc=green:60)' };
			if (url.endsWith('/auth/accesstoken')) return Response.json({ access_token: 'tok-1', expires_in: 1200 });
			if (url.includes('/family/publication/')) return new Response(recorded('family-ep2110298.xml'), { status: 200, headers });
			const biblio = /docdb\/(\w\w)\.(\d+)\.(\w+)\/biblio$/.exec(url);
			if (biblio) {
				const body = biblio.slice(1).join('.') === 'EP.2110298.A3' ? recorded('ep2110298a3-biblio.xml') : emptyBiblio(biblio[1], biblio[2], biblio[3]);
				return new Response(body, { status: 200, headers });
			}
			if (url.endsWith('/patent/applications/search')) {
				const query = String(JSON.parse(String(init?.body)).q);
				const application = applications[query.split(':').pop() ?? ''];
				return Response.json({ count: 1, patentFileWrapperDataBag: [{ applicationNumberText: application }] });
			}
			const byNumber = /\/patent\/applications\/(\d+)$/.exec(url);
			if (byNumber) return Response.json({ count: 1, patentFileWrapperDataBag: [{ applicationNumberText: byNumber[1] }] });
			if (url.endsWith('/enriched_cited_reference_metadata/v3/records')) {
				const criteria = new URLSearchParams(String(init?.body)).get('criteria') ?? '';
				const docs = criteria.includes('12103744') ? [enrichedRow] : [];
				return Response.json({ response: { numFound: docs.length, docs } });
			}
			return new Response('not recorded', { status: 404, headers });
		};
		const host = createFakeHost({ fetch });
		return { urls, host, ctx: { connectors: createConnectors(host) } as ToolContext };
	}

	const definition = officeTools().find((d) => d.name === 'examiner_baseline')!;

	it('walks the family on the host keys alone, then serves the Baseline from the host cache', async () => {
		expect([definition.access, definition.annotations?.title]).toEqual(['epoOps', 'Examiner Baseline']);
		const { urls, host, ctx } = upstream();

		const baseline = (await definition.handler(definition.input.parse({ publication: ' EP2110298B1 ' }), ctx)) as Baseline;

		// Only the offices were called: OPS and USPTO ODP, never a FlowLeap host.
		expect(new Set(urls.map((u) => new URL(u).host))).toEqual(new Set(['ops.epo.org', 'api.uspto.gov']));
		expect(baseline.offices).toEqual(['EP', 'US']);
		expect(baseline.gaps.map((g) => [g.member, g.source, g.reason])).toEqual([
			['US7722129B2', 'ops_biblio', 'no_citation_record'],
			['US8056987B2', 'ops_biblio', 'no_citation_record'],
			['US8056987B2', 'uspto_enriched', 'no_citation_record'],
		]);
		expect(baseline.membersWalked.find((m) => m.representativePublication === 'US7722129B2')?.usptoEnriched).toEqual({
			applicationNumber: '12103744', status: 'read', rows: 1, total: 1, unidentifiedRows: 0,
		});
		expect(baseline.documents.find((d) => d.document === 'US5135330')?.cells.US?.text).toBe('X cl. 1 (US OA 2009-05-01)');
		expect(baseline.nplResolution).toEqual({ references: 0, matched: 0, candidates: 0, notFound: 0, failed: 0, skipped: 0 });

		// The cache key carries the three shape versions (the #433 lesson).
		const key = getCacheKey('examiner-baseline', {
			shape: EXAMINER_BASELINE_SHAPE_VERSION,
			ops: OPS_RESPONSE_SHAPE_VERSION,
			npl: NPL_RESOLVE_SHAPE_VERSION,
			publication: 'EP2110298B1',
		});
		// The cache keeps the whole Baseline; the answer adds the counts of the three limits and the gap summary.
		const {
			documentsTotal, documentsReturned, membersWalkedTotal, membersWalkedReturned, gapsTotal, gapsReturned, gapSummary,
			...whole
		} = baseline;
		// The answer lists the requested member first; the cached Baseline keeps family order.
		const stored = host.store.get(key) as Baseline;
		expect({ ...stored, membersWalked: [] }).toEqual({ ...whole, membersWalked: [] });
		expect(stored.membersWalked.map((m) => m.representativePublication).sort()).toEqual(
			whole.membersWalked.map((m) => m.representativePublication).sort()
		);
		expect([membersWalkedTotal, membersWalkedReturned, gapsTotal, gapsReturned]).toEqual([3, 3, 3, 3]);
		expect(gapSummary).toEqual([
			{ reason: 'no_citation_record', source: 'ops_biblio', count: 2, byOffice: { US: 2 } },
			{ reason: 'no_citation_record', source: 'uspto_enriched', count: 1, byOffice: { US: 1 } },
		]);
		expect([documentsTotal, documentsReturned]).toEqual([baseline.documents.length, baseline.documents.length]);
		const calls = urls.length;
		expect(await definition.handler(definition.input.parse({ publication: 'EP2110298B1' }), ctx)).toEqual(baseline);
		// A smaller limit is served from the same cache entry: no second walk.
		const two = (await definition.handler(definition.input.parse({ publication: 'EP2110298B1', limit: 2 }), ctx)) as Baseline;
		expect(two.documents).toEqual(baseline.documents.slice(0, 2));
		expect([two.documentsTotal, two.documentsReturned]).toEqual([baseline.documents.length, 2]);
		expect(urls.length).toBe(calls);
	});

	it('limits the matrix rows, the members and the gap rows: defaults 50, 25 and 25, at most 1000, never below 1', () => {
		expect(definition.input.parse({ publication: 'EP1B1' })).toStrictEqual({
			publication: 'EP1B1',
			limit: EXAMINER_BASELINE_DEFAULT_LIMIT,
			members_limit: EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT,
			gaps_limit: EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT,
		});
		expect([EXAMINER_BASELINE_DEFAULT_LIMIT, EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT, EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT]).toEqual([50, 25, 25]);
		for (const field of ['members_limit', 'gaps_limit']) {
			expect(definition.input.safeParse({ publication: 'EP1B1', [field]: 1001 }).success).toBe(false);
			expect(definition.input.safeParse({ publication: 'EP1B1', [field]: 0 }).success).toBe(false);
		}
		expect(definition.input.safeParse({ publication: 'EP1B1', limit: 1001 }).success).toBe(false);
		expect(definition.input.safeParse({ publication: 'EP1B1', limit: 0 }).success).toBe(false);
	});
});

// ============================================================================
// Shared keys (ADR 0026): the walk on FlowLeap's House keys
// ============================================================================

/** A family of `count` EP members, one publication each. */
function epFamily(count: number) {
	return {
		representatives: {
			members: Array.from({ length: count }, (_, i) => ({
				application: `EP${i + 1} (A)`,
				representativePublication: `EP${i + 1}B1`,
				publications: [`EP${i + 1}B1`],
			})),
		},
	};
}

function cachedBaselines(host: { store: Map<string, unknown> }): string[] {
	return [...host.store.keys()].filter((k) => k.includes('examiner-baseline'));
}

describe('collectBaseline — a spent live data budget', () => {
	const resetsAt = new Date(Date.UTC(2026, 10, 22));

	it('stops every read and answers a partial Baseline that says the budget is spent', async () => {
		for (const error of [
			new LiveDataBudgetExhaustedError('epo', resetsAt, 3600, 'Budget used up. Add your own key.'),
			new TrialDataBudgetExhaustedError('epo', resetsAt, 3600, 'Budget used up. Add your own key.'),
		]) {
			const host = createFakeHost();
			host.errorDetails = () => ({ keysPageUrl: 'https://example.test/keys', nextStep: { actor: 'human' } });
			const ctx: ToolContext = { connectors: createConnectors(host) };
			const calls: string[] = [];
			const run: ToolRunner = async (name, input) => {
				if (name === 'get_family') {
					return epFamily(12);
				}
				calls.push(String(input.patent_number));
				await Promise.resolve();
				// The first round of four reads answers; the budget refuses the second round, and would refuse every later read.
				if (calls.length > 4) {
					throw error;
				}
				return { citedReferences: [] };
			};
			const tool = examinerBaselineTool(run);
			const baseline = (await tool.handler(tool.input.parse({ publication: 'EP1B1' }), ctx)) as Baseline;

			expect(baseline.coverage).toStrictEqual({
				complete: false,
				membersTotal: 12,
				membersWalked: 8,
				budgetMs: EXAMINER_BASELINE_BUDGET_MS,
				reason: 'data_budget',
				dataBudget: {
					office: 'epo',
					state: 'spent',
					code: error.code,
					resetsAt: resetsAt.toISOString(),
					message: 'Budget used up. Add your own key.',
					keysPageUrl: 'https://example.test/keys',
					nextStep: { actor: 'human' },
				},
			});
			// Two rounds of four were started; after the refusal no read starts anywhere.
			expect(calls).toHaveLength(8);
			expect(baseline.gapSummary).toContainEqual({ reason: 'not_walked', source: 'ops_biblio', count: 4, byOffice: { EP: 4 } });
			expect(baseline.gaps.find((g) => g.reason === 'not_walked')?.message).toMatch(/today's shared patent-data budget is spent after 8 of 12/);
			// The refused reads keep the budget's own code on their member.
			const refused = baseline.membersWalked.flatMap((m) => m.publications).filter((p) => p.status === 'read_failed');
			expect(refused.map((p) => p.error?.code)).toEqual([error.code, error.code, error.code, error.code]);
			expect(cachedBaselines(host)).toHaveLength(0);
		}
	});

	it('answers the usual 429 when the budget was spent before any member was read', async () => {
		const error = new LiveDataBudgetExhaustedError('epo', resetsAt, 3600);
		const run: ToolRunner = async (name) => {
			if (name === 'get_family') {
				return epFamily(6);
			}
			throw error;
		};
		await expect(collectBaseline('EP1B1', run, CTX)).rejects.toBe(error);
	});
});

describe('collectBaseline — the share of the live data budget one call may spend', () => {
	const resetsAt = new Date(Date.UTC(2026, 10, 22));

	it('is a third of the daily budget, and never more than half of what is left', () => {
		expect([
			callShare({ remaining: 300, cap: 300 }),
			callShare({ remaining: 150, cap: 300 }),
			callShare({ remaining: 51, cap: 300 }),
			callShare({ remaining: 1, cap: 300 }),
			callShare({ remaining: 0, cap: 300 }),
		]).toEqual([100, 75, 26, 1, 1]);
	});

	it('stops the walk when the call has spent its EPO share, and says so', async () => {
		// The host charges one call per uncached office read, as the backend does.
		const left = { epo: 300, uspto: 300 };
		const host = createFakeHost({
			liveDataBudget: (office) => ({ remaining: left[office], cap: 300, resetsAt }),
		});
		const ctx: ToolContext = { connectors: createConnectors(host) };
		let biblioReads = 0;
		const run: ToolRunner = async (name) => {
			left.epo -= 1;
			if (name === 'get_family') {
				return epFamily(150);
			}
			biblioReads += 1;
			return { citedReferences: [] };
		};
		const tool = examinerBaselineTool(run);
		const baseline = (await tool.handler(tool.input.parse({ publication: 'EP1B1', gaps_limit: 1000 }), ctx)) as Baseline;

		// The family read and 99 bibliography reads: 100 of the 300 calls of the day.
		expect(biblioReads).toBe(99);
		expect(left.epo).toBe(200);
		expect(baseline.coverage).toMatchObject({
			complete: false,
			membersTotal: 150,
			membersWalked: 99,
			reason: 'data_budget',
			dataBudget: { office: 'epo', state: 'call_share', spentByCall: 100, remaining: 200, cap: 300, resetsAt: resetsAt.toISOString() },
		});
		expect(baseline.coverage?.dataBudget?.message).toMatch(/spent its share of today's shared patent-data budget for EPO OPS: 100 live calls \(200 of 300 are left/);
		expect(baseline.gaps.find((g) => g.reason === 'not_walked')?.message).toMatch(/this call spent its share of today's shared patent-data budget after 99 of 150/);
		expect(cachedBaselines(host)).toHaveLength(0);
	});

	it('does not limit a caller the host does not budget (an own key)', async () => {
		const host = createFakeHost({ liveDataBudget: () => undefined });
		const collected = await collectBaseline(
			'EP1B1',
			async (name) => (name === 'get_family' ? epFamily(150) : { citedReferences: [] }),
			{ connectors: createConnectors(host) }
		);
		expect(collected.coverage).toMatchObject({ complete: true, membersWalked: 150 });
		expect(collected.coverage?.dataBudget).toBeUndefined();
	});

	it('leaves out USPTO enriched reads when the USPTO share is spent; the EPO walk goes on', async () => {
		const grants = ['US8000001B2', 'US8000002B2', 'US8000003B2'];
		const us = {
			representatives: { members: grants.map((g) => ({ application: `${g} (A)`, representativePublication: g, publications: [g] })) },
		};
		let usptoLeft = 2;
		const host = createFakeHost({
			liveDataBudget: (office) => (office === 'uspto' ? { remaining: usptoLeft, cap: 300, resetsAt } : undefined),
		});
		const ctx: ToolContext = { connectors: createConnectors(host) };
		const grantReads: string[] = [];
		const run: ToolRunner = async (name, input) => {
			if (name === 'get_family') {
				return us;
			}
			if (name === 'get_us_grant') {
				usptoLeft -= 1;
				grantReads.push(String(input.patent_number));
				return { applicationNumberText: '12000001' };
			}
			if (name === 'search_office_action_citations') {
				usptoLeft -= 1;
				return { total: 0, citations: [] };
			}
			return { citedReferences: [{ docId: 'US1234567', citedBy: 'examiner' }] };
		};
		const tool = examinerBaselineTool(run);
		const baseline = (await tool.handler(tool.input.parse({ publication: 'US8000001B2' }), ctx)) as Baseline;

		// Two calls were left: the share of this call is one grant.
		expect(grantReads).toEqual(['8000001']);
		expect(baseline.coverage).toMatchObject({ complete: true, membersWalked: 3, dataBudget: { office: 'uspto', state: 'call_share' } });
		expect(baseline.coverage?.reason).toBeUndefined();
		const capped = baseline.gaps.filter((g) => g.reason === 'capped');
		expect(capped.map((g) => g.member)).toEqual(['US8000002B2', 'US8000003B2']);
		expect(capped[0].message).toMatch(/this call spent its share of today's shared patent-data budget for USPTO ODP/);
		// A Baseline a budget cut short is not the Baseline: not cached.
		expect(cachedBaselines(host)).toHaveLength(0);
	});
});

describe('collectBaseline — a refusal of the shared office quota', () => {
	function quotaRunner(error: unknown, calls: string[]): ToolRunner {
		return async (name, input) => {
			if (name === 'get_family') {
				return epFamily(8);
			}
			calls.push(String(input.patent_number));
			await Promise.resolve();
			if (input.patent_number === 'EP1B1') {
				throw error;
			}
			return { citedReferences: [] };
		};
	}

	it('stops every read on a 503 that carries shared_quota', async () => {
		const calls: string[] = [];
		const refusal = new ToolError(503, 'upstream_unavailable', 'shared quota busy', {
			service: 'EPO OPS',
			retry_after: 12,
			shared_quota: { bucket: 'retrieval', per_minute: 200 },
		});
		const collected = await collectBaseline('EP1B1', quotaRunner(refusal, calls), CTX);

		// The first four reads were in flight; no fifth read met the same refusal.
		expect(calls).toHaveLength(4);
		expect(collected.coverage).toStrictEqual({
			complete: false,
			membersTotal: 8,
			membersWalked: 4,
			budgetMs: EXAMINER_BASELINE_BUDGET_MS,
			reason: 'shared_quota',
			retryAfterSeconds: 12,
		});
		expect(collected.biblio.EP1B1).toMatchObject({ ok: false, error: { status: 503, code: 'upstream_unavailable' } });
		expect(assembleBaseline(collected).gaps.find((g) => g.reason === 'not_walked')?.message).toMatch(/shared office quota was busy/);
	});

	it('keeps a 503 without shared_quota as one failed read: the walk goes on', async () => {
		const calls: string[] = [];
		const collected = await collectBaseline(
			'EP1B1',
			quotaRunner(new ToolError(503, 'upstream_unavailable', 'office down', { retry_after: 5 }), calls),
			CTX
		);
		expect(calls).toHaveLength(8);
		expect(collected.coverage).toMatchObject({ complete: true, membersWalked: 8 });
	});
});

describe('examiner_baseline — which failed reads keep a Baseline out of the cache', () => {
	it('tells a permanent 4xx from a failure a later call can mend', () => {
		const failure = (status: number | null) => ({ status, code: 'X', message: 'x' });
		expect([400, 404, 422].map((s) => isTransientFailure(failure(s)))).toEqual([false, false, false]);
		expect([408, 429, 500, 502, 503, 504, null].map((s) => isTransientFailure(failure(s)))).toEqual([true, true, true, true, true, true, true]);
		expect(isTransientFailure(undefined)).toBe(true);
	});

	async function walkWith(error: ToolError) {
		const host = createFakeHost();
		const ctx: ToolContext = { connectors: createConnectors(host) };
		const family = {
			representatives: {
				members: [
					{ application: 'EP1 (A)', representativePublication: 'EP1B1', publications: ['EP1B1'] },
					{ application: 'SG1 (A)', representativePublication: 'SG10201707569YA', publications: ['SG10201707569YA'] },
				],
			},
		};
		const run: ToolRunner = async (name, input) => {
			if (name === 'get_family') {
				return family;
			}
			if (input.patent_number === 'SG10201707569YA') {
				throw error;
			}
			return { citedReferences: [{ docId: 'US1234567', citedBy: 'examiner' }] };
		};
		const tool = examinerBaselineTool(run);
		const baseline = (await tool.handler(tool.input.parse({ publication: 'EP1B1' }), ctx)) as Baseline;
		return { baseline, host };
	}

	it('caches a Baseline whose only failed read is a permanent 422 or 404: a stable gap row', async () => {
		for (const error of [new ToolError(422, 'INVALID_INPUT', 'bad number'), new ToolError(404, 'NOT_FOUND', 'no such document')]) {
			const { baseline, host } = await walkWith(error);
			expect(baseline.gaps.map((g) => [g.member, g.reason])).toEqual([
				['SG10201707569YA', 'read_failed'],
				['SG10201707569YA', 'no_citation_record'],
			]);
			expect(cachedBaselines(host)).toHaveLength(1);
		}
	});

	it('does not cache a Baseline with a 5xx read', async () => {
		const { host } = await walkWith(new ToolError(502, 'INTERNAL_ERROR', 'office down'));
		expect(cachedBaselines(host)).toHaveLength(0);
	});
});

describe('examiner_baseline — the hard deadline of a read in flight', () => {
	afterEach(() => {
		vi.useRealTimers();
	});
	const HARD_MS = EXAMINER_BASELINE_BUDGET_MS + EXAMINER_BASELINE_GRACE_MS;

	it('abandons a read that does not answer by the budget plus the grace: its member is not walked', async () => {
		vi.useFakeTimers({ now: Date.UTC(2026, 10, 21, 12, 0, 0) });
		const run: ToolRunner = async (name, input) => {
			if (name === 'get_family') {
				return epFamily(6);
			}
			if (input.patent_number === 'EP2B1') {
				// The office never answers.
				return new Promise(() => {});
			}
			return { citedReferences: [] };
		};
		let settled = false;
		const pending = collectBaseline('EP1B1', run, CTX).finally(() => {
			settled = true;
		});
		await vi.advanceTimersByTimeAsync(HARD_MS - 1);
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		const collected = await pending;

		expect(collected.coverage).toStrictEqual({
			complete: false,
			membersTotal: 6,
			membersWalked: 5,
			budgetMs: EXAMINER_BASELINE_BUDGET_MS,
			reason: 'time_budget',
		});
		expect(assembleBaseline(collected).gaps.filter((g) => g.reason === 'not_walked').map((g) => g.member)).toEqual(['EP2B1']);
	});

	it('answers 503 when the family read itself does not answer in that time', async () => {
		vi.useFakeTimers({ now: Date.UTC(2026, 10, 21, 12, 0, 0) });
		const outcome = collectBaseline('EP1B1', () => new Promise(() => {}), CTX).then(
			() => 'walked',
			(error: unknown) => error
		);
		await vi.advanceTimersByTimeAsync(HARD_MS);
		expect(await outcome).toMatchObject({ status: 503, code: 'upstream_unavailable', details: { retry_after: 30 } });
	});

	it('abandons OpenAlex lookups that pass the same deadline: every NPL row is skipped, nothing is cached', async () => {
		vi.useFakeTimers({ now: Date.UTC(2026, 10, 21, 12, 0, 0) });
		const host = createFakeHost();
		const ctx: ToolContext = { connectors: createConnectors(host) };
		const run: ToolRunner = async (name) => {
			if (name === 'get_family') {
				return epFamily(1);
			}
			if (name === 'get_npl_work') {
				return new Promise(() => {});
			}
			return { citedReferences: [{ npl: 'Smith, J. A paper. 2001.', citedBy: 'examiner' }] };
		};
		const tool = examinerBaselineTool(run);
		const pending = tool.handler(tool.input.parse({ publication: 'EP1B1' }), ctx) as Promise<Baseline>;
		await vi.advanceTimersByTimeAsync(HARD_MS);
		const baseline = await pending;

		expect(baseline.coverage).toMatchObject({ complete: true });
		expect(baseline.nplResolution).toEqual({ references: 1, matched: 0, candidates: 0, notFound: 0, failed: 0, skipped: 1 });
		expect(baseline.documents[0].nplWork).toMatchObject({ status: 'skipped' });
		expect(cachedBaselines(host)).toHaveLength(0);
	});
});

describe('examiner_baseline — the size of the answer', () => {
	// 60 members: every third one has no citation record, so the Baseline has 20 gap rows.
	const run: ToolRunner = async (name, input) => {
		if (name === 'get_family') {
			return epFamily(60);
		}
		const index = Number(/^EP(\d+)B1$/.exec(String(input.patent_number))?.[1]);
		return index % 3 === 0 ? { citedReferences: [] } : { citedReferences: [{ docId: `US${7000000 + index}`, citedBy: 'examiner' }] };
	};

	it('returns the first 25 members and gap rows by default, with the totals and a summary of every gap', async () => {
		const host = createFakeHost();
		const ctx: ToolContext = { connectors: createConnectors(host) };
		const tool = examinerBaselineTool(run);
		const baseline = (await tool.handler(tool.input.parse({ publication: 'EP40B1', gaps_limit: 5 }), ctx)) as Baseline;

		expect({
			members: baseline.membersWalked.length,
			membersWalkedTotal: baseline.membersWalkedTotal,
			membersWalkedReturned: baseline.membersWalkedReturned,
			gaps: baseline.gaps.length,
			gapsTotal: baseline.gapsTotal,
			gapsReturned: baseline.gapsReturned,
			gapSummary: baseline.gapSummary,
			documents: [baseline.documents.length, baseline.documentsTotal, baseline.documentsReturned],
		}).toStrictEqual({
			members: 25,
			membersWalkedTotal: 60,
			membersWalkedReturned: 25,
			gaps: 5,
			gapsTotal: 20,
			gapsReturned: 5,
			gapSummary: [{ reason: 'no_citation_record', source: 'ops_biblio', count: 20, byOffice: { EP: 20 } }],
			documents: [40, 40, 40],
		});
		// The requested member first, then family order.
		expect(baseline.membersWalked.slice(0, 3).map((m) => m.representativePublication)).toEqual(['EP40B1', 'EP1B1', 'EP2B1']);

		// The cache keeps the whole lists, in family order: a higher limit costs no second walk.
		const stored = host.store.get(cachedBaselines(host)[0]) as Baseline;
		expect([stored.membersWalked.length, stored.gaps.length, stored.membersWalked[0].representativePublication]).toEqual([60, 20, 'EP1B1']);
		expect(stored.gapSummary).toBeUndefined();
		const all = (await tool.handler(tool.input.parse({ publication: 'EP40B1', members_limit: 1000, gaps_limit: 1000 }), ctx)) as Baseline;
		expect([all.membersWalked.length, all.gaps.length]).toEqual([60, 20]);
	});

	it('lists the gaps of the requested member first, then read gaps, then capped, then not_walked', () => {
		const gap = (member: string, reason: 'no_citation_record' | 'read_failed' | 'not_walked' | 'capped') => ({
			office: member.slice(0, 2),
			member,
			source: reason === 'capped' ? ('uspto_enriched' as const) : ('ops_biblio' as const),
			reason,
			message: reason,
		});
		const baseline: Baseline = {
			publication: 'EP3B1',
			offices: ['EP', 'US'],
			membersWalked: [],
			documents: [],
			gaps: [gap('EP1B1', 'not_walked'), gap('US2B1', 'capped'), gap('JP1B1', 'read_failed'), gap('EP3B1', 'no_citation_record'), gap('EP4B1', 'not_walked')],
			dedupe: 'docdb-number',
		};
		const answer = limitAnswer(baseline, { limit: 10, membersLimit: 10, gapsLimit: 3 });

		expect(answer.gaps.map((g) => g.member)).toEqual(['EP3B1', 'JP1B1', 'US2B1']);
		expect([answer.gapsTotal, answer.gapsReturned]).toEqual([5, 3]);
		expect(answer.gapSummary).toEqual([
			{ reason: 'not_walked', source: 'ops_biblio', count: 2, byOffice: { EP: 2 } },
			{ reason: 'capped', source: 'uspto_enriched', count: 1, byOffice: { US: 1 } },
			{ reason: 'read_failed', source: 'ops_biblio', count: 1, byOffice: { JP: 1 } },
			{ reason: 'no_citation_record', source: 'ops_biblio', count: 1, byOffice: { EP: 1 } },
		]);
		// The whole Baseline is not changed.
		expect(baseline.gaps[0].member).toBe('EP1B1');
	});

	it('keeps a large partial Baseline small: 400 members, default limits', async () => {
		// A family of the size of the CRISPR family, every member with ten citations of its own.
		const big: ToolRunner = async (name, input) => {
			if (name === 'get_family') {
				return epFamily(400);
			}
			const index = Number(/^EP(\d+)B1$/.exec(String(input.patent_number))?.[1]);
			if (index % 4 === 0) {
				return { citedReferences: [] };
			}
			return {
				citedReferences: Array.from({ length: 10 }, (_, i) => ({
					docId: `US${7000000 + index * 10 + i}`,
					kind: 'B2',
					citedBy: 'examiner',
					category: 'X',
					relevantClaims: '1-10',
				})),
			};
		};
		const tool = examinerBaselineTool(big);
		const all = tool.input.parse({ publication: 'EP1B1', limit: 1000, members_limit: 1000, gaps_limit: 1000 });
		const whole = JSON.stringify(await tool.handler(all, CTX)).length;
		const answer = JSON.stringify(await tool.handler(tool.input.parse({ publication: 'EP1B1' }), CTX)).length;

		expect(whole).toBeGreaterThan(300_000);
		expect(answer).toBeLessThan(30_000);
	});
});
