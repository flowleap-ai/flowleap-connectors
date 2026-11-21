import { describe, it, expect } from 'vitest';
import {
	TEXT_OFFICE_COVERAGE,
	OFFICES_WITHOUT_TEXT_SOURCE,
	FAMILY_MEMBER_WORKAROUND,
	textOfficesOf,
	servedTextOffices,
	textSourceFor,
	officeList,
	shortCoverageSentences,
	officeCoverageSentence,
	familyMemberWorkaroundParagraph,
	familyMemberWorkaroundNote,
	paidTextRoute,
	officeCoverageBlock,
} from './office-coverage.js';

// The module is the ONE place that says which office has text (ADR 0024).
// These tests hold the table and the no-source set consistent with each
// other and with the measured facts of the research doc; the served prose
// is asserted over HTTP in tests/routes (the spec's seam), not here.
describe('office coverage (ADR 0024)', () => {
	it('names no office both as served and as without a text source', () => {
		const served = new Set([...textOfficesOf('epo_ops'), ...textOfficesOf('bigquery')]);
		for (const office of OFFICES_WITHOUT_TEXT_SOURCE) {
			expect(served.has(office), `${office} is in both sets`).toBe(false);
		}
	});

	it('serves claims for EP, WO and US, and description for EP and WO only', () => {
		expect(TEXT_OFFICE_COVERAGE.claims).toEqual([
			{ office: 'EP', source: 'epo_ops' },
			{ office: 'WO', source: 'epo_ops' },
			{ office: 'US', source: 'bigquery' },
		]);
		expect(TEXT_OFFICE_COVERAGE.description).toEqual([
			{ office: 'EP', source: 'epo_ops' },
			{ office: 'WO', source: 'epo_ops' },
		]);
	});

	it('names the eight offices with no text source', () => {
		expect([...OFFICES_WITHOUT_TEXT_SOURCE]).toEqual(['CN', 'JP', 'KR', 'CA', 'AU', 'FR', 'DE', 'GB']);
	});

	it('carries one measured workaround share per office without text, with the data edition', () => {
		expect(FAMILY_MEMBER_WORKAROUND.tool).toBe('get_family');
		expect(FAMILY_MEMBER_WORKAROUND.dataEdition).toBe('PATSTAT 2026 Spring');
		expect(FAMILY_MEMBER_WORKAROUND.shares).toEqual({ CA: 95, AU: 88, FR: 60, DE: 55, GB: 54, JP: 48, KR: 38, CN: 13 });
		expect(Object.keys(FAMILY_MEMBER_WORKAROUND.shares).sort()).toEqual([...OFFICES_WITHOUT_TEXT_SOURCE].sort());
	});

	it('answers the offices one source serves text for', () => {
		expect([...textOfficesOf('epo_ops')]).toEqual(['EP', 'WO']);
		expect([...textOfficesOf('bigquery')]).toEqual(['US']);
	});

	it('answers every office with a text source, in table order, each once', () => {
		expect([...servedTextOffices()]).toEqual(['EP', 'WO', 'US']);
	});

	it('answers the source of one section for one office, and null where the table has none', () => {
		expect(textSourceFor('claims', 'US')).toBe('bigquery');
		expect(textSourceFor('claims', 'EP')).toBe('epo_ops');
		expect(textSourceFor('description', 'US')).toBeNull();
		expect(textSourceFor('description', 'DE')).toBeNull();
		expect(textSourceFor('claims', '')).toBeNull();
	});

	it('lists offices as words with the conjunction asked for', () => {
		expect(officeList(['EP', 'WO', 'US'], 'or')).toBe('EP, WO or US');
		expect(officeList(['EP', 'WO'])).toBe('EP and WO');
		expect(officeList(['US'])).toBe('US');
	});

	it('builds short coverage sentences that name exactly the served offices of a section', () => {
		const claims = shortCoverageSentences('claims');
		for (const token of ['EP', 'WO', 'US', 'EPO OPS', 'FlowLeap US full text (paid)', 'FULLTEXT_UNAVAILABLE']) expect(claims).toContain(token);
		const description = shortCoverageSentences('description');
		for (const token of ['EP', 'WO', 'EPO OPS', 'FULLTEXT_UNAVAILABLE']) expect(description).toContain(token);
		expect(description).not.toContain('FlowLeap US full text');
		// The US source is a product term in every served sentence: no vendor name reaches the model.
		for (const sentence of [claims, description]) expect(sentence).not.toContain('BigQuery');
		// US is a served text office with no description source: the sentence says so beside FULLTEXT_UNAVAILABLE.
		expect(description).toMatch(/\bUS\b[^.]*FULLTEXT_UNAVAILABLE/);
		for (const sentence of [claims, description]) {
			for (const office of OFFICES_WITHOUT_TEXT_SOURCE) expect(sentence).not.toMatch(new RegExp(`\\b${office}\\b`));
			expect(sentence).not.toContain(';');
		}
	});

	it('builds office-coverage sentences that name each served office and the no_source answer, in short sentences', () => {
		const sentence = officeCoverageSentence();
		for (const token of ['EP', 'WO', 'US', 'EPO OPS', 'FlowLeap US full text (paid)', 'FULLTEXT_UNAVAILABLE', 'no_source']) {
			expect(sentence).toContain(token);
		}
		expect(sentence).not.toContain('BigQuery');
		expect(sentence).not.toMatch(/not wired/i);
		// ASD-STE100: one statement per sentence, no clauses chained with a semicolon.
		expect(sentence).not.toContain(';');
	});

	it('builds a workaround paragraph that names the tool, every share, the edition and the two limits', () => {
		const paragraph = familyMemberWorkaroundParagraph();
		expect(paragraph).toContain('get_family');
		expect(paragraph).toContain('PATSTAT 2026 Spring');
		for (const [office, share] of Object.entries(FAMILY_MEMBER_WORKAROUND.shares)) {
			expect(paragraph).toContain(`${office} ${share}%`);
		}
		expect(paragraph).toContain(familyMemberWorkaroundNote());
		expect(paragraph).not.toContain(';');
	});

	it('builds a note of short sentences that carries both limits and no pending office', () => {
		const note = familyMemberWorkaroundNote();
		expect(note).toMatch(/freedom-to-operate/);
		expect(note).toMatch(/infringement/);
		expect(note).toMatch(/validity/);
		expect(note).toContain(officeList(servedTextOffices(), 'or'));
		expect(note).not.toMatch(/not wired|pending|soon/i);
		expect(note).not.toContain(';');
		// The note and the structured limits are the same text: neither can drift from the other.
		for (const limit of FAMILY_MEMBER_WORKAROUND.limits) expect(note).toContain(limit);
	});
});

describe('the paid text route (ADR 0019 decision 3)', () => {
	it("names the backend's tool of the same name over the FlowLeap MCP row for a FlowLeap-run source", () => {
		expect(paidTextRoute('claims', 'US', 'US5135330A')).toEqual({
			tool: 'get_claims',
			mcpTool: 'mcp__flowleap__get_claims',
			source: 'bigquery',
			docId: 'US5135330A',
		});
	});

	it('names no paid route for an office-run source, nor where the table has none', () => {
		// EP claims come from EPO OPS: a host without them lacks a key, not a service.
		expect(paidTextRoute('claims', 'EP', 'EP1000000B1')).toBeNull();
		// US description: the table has no source at all (the BigQuery table is claims-only).
		expect(paidTextRoute('description', 'US', 'US5135330A')).toBeNull();
		expect(paidTextRoute('claims', 'JP', 'JP2020000001A')).toBeNull();
	});
});

describe('officeCoverageBlock: the US claims row names the source the server reads', () => {
	const usRow = (block: ReturnType<typeof officeCoverageBlock>) => block.get_claims.find(row => row.office === 'US');

	it('the publication index, with its edition and the covered-through date', () => {
		const block = officeCoverageBlock({
			bigqueryConfigured: true,
			usClaims: { source: 'publication_index', asOf: '2026-09-23', coveredThrough: '2026-04-21' },
		});
		expect(usRow(block)).toEqual({
			office: 'US',
			source: 'publication_index',
			configured: true,
			asOf: '2026-09-23',
			coveredThrough: '2026-04-21',
		});
		// The OPS rows do not change.
		expect(block.get_claims.filter(row => row.office !== 'US')).toEqual([
			{ office: 'EP', source: 'epo_ops' },
			{ office: 'WO', source: 'epo_ops' },
		]);
	});

	it('the index with dates the server cannot read now: the source, no dates', () => {
		const block = officeCoverageBlock({ bigqueryConfigured: true, usClaims: { source: 'publication_index' } });
		expect(usRow(block)).toEqual({ office: 'US', source: 'publication_index', configured: true });
	});

	it('no index: the BigQuery fallback row, as before', () => {
		expect(usRow(officeCoverageBlock({ bigqueryConfigured: true }))).toEqual({ office: 'US', source: 'bigquery', configured: true });
		expect(usRow(officeCoverageBlock({ bigqueryConfigured: false }))).toEqual({ office: 'US', source: 'bigquery', configured: false });
	});
});
