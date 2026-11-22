/*---------------------------------------------------------------------------------------------
 *  Bounded default answers (./answer-size.ts): the default answer of a large
 *  family, event list, document list and file wrapper is small enough to read
 *  in a chat, it states the true totals, and a parameter returns the rest.
 *--------------------------------------------------------------------------------------------*/

import { describe, expect, it } from 'vitest';
import type { CitedReference, EquivalentsFamilyData, FamilyMember, FamilyResponse, LegalResponse } from '../ops/types.js';
import { REPRESENTATIVE_PUBLICATION_RULE, type FamilyRepresentatives } from '../representative-publication.js';
import type { ODPDocumentsResponse } from '../uspto-odp/documents.js';
import type { ODPSearchResponse } from '../uspto-odp/patent-search.js';
import {
	CITED_REFERENCES_DEFAULT_LIMIT,
	DOCUMENTS_DEFAULT_LIMIT,
	FAMILY_DEFAULT_LIMIT,
	LEGAL_STATUS_DEFAULT_LIMIT,
	documentsAnswer,
	familyAnswer,
	fileWrapperAnswer,
	SUMMARY_FAMILY_MEMBERS,
	SUMMARY_FAMILY_PUBLICATIONS,
	SUMMARY_LEGAL_EVENTS,
	legalStatusPage,
	legalStatusPayload,
	summaryFamily,
	summaryLegalStatus,
	withCitedReferencesPage,
} from './answer-size.js';
import { attachCoverage, attachRepresentatives } from './family-coverage.js';
import { officeTools } from './office-tools.js';

/** The size of an answer as an MCP client receives it: compact JSON. */
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const CHAT_BUDGET = 25_000;

/** A family of `count` members: every member has an A1 and a B1, alternating US and EP. */
function family(count: number): FamilyResponse {
	const members = Array.from({ length: count }, (_, i) => {
		const office = i % 2 === 0 ? 'US' : 'EP';
		const number = String(1000000 + i);
		return {
			application: `${office}${number} (A)`,
			representativePublication: `${office}${number}B1`,
			isGrant: true,
			publications: [`${office}${number}A1`, `${office}${number}B1`],
		};
	});
	const rows = members.flatMap((m) =>
		m.publications.map((publication) => ({
			country: publication.slice(0, 2),
			number: publication,
			kind: publication.slice(-2),
			date: '20200101',
			refType: 'publication',
			publication,
			docdbApplication: null,
		}))
	);
	return {
		docId: 'EP1000001',
		members: rows,
		representatives: { rule: 'first-grant-else-earliest', members, note: 'One entry per family member.' },
		memberCount: members.length,
		recordCount: rows.length,
	} as unknown as FamilyResponse;
}

describe('familyAnswer', () => {
	const large = family(391);

	it('answers a large family with one page of members, the totals and no row list', () => {
		const answer = familyAnswer(large, { view: 'summary', limit: FAMILY_DEFAULT_LIMIT, offset: 0 });
		expect(answer.view).toBe('summary');
		expect(answer.representatives?.members).toHaveLength(FAMILY_DEFAULT_LIMIT);
		expect(answer.representatives?.rule).toBe('first-grant-else-earliest');
		expect(answer.representativesTotal).toBe(391);
		expect(answer.representativesReturned).toBe(FAMILY_DEFAULT_LIMIT);
		expect(answer.memberCount).toBe(391);
		expect(answer.recordCount).toBe(782);
		expect(answer.recordsTotal).toBe(782);
		expect(answer.recordsReturned).toBe(0);
		expect(answer).not.toHaveProperty('members');
		expect(answer.countries).toEqual({ US: 196, EP: 195 });
		expect(answer.next).toContain('offset=100');
		expect(bytes(answer)).toBeLessThan(CHAT_BUDGET);
	});

	it('pages through every member with offset', () => {
		const seen: string[] = [];
		for (let offset = 0; offset < 391; offset += FAMILY_DEFAULT_LIMIT) {
			const answer = familyAnswer(large, { view: 'summary', limit: FAMILY_DEFAULT_LIMIT, offset });
			expect(answer.offset).toBe(offset);
			seen.push(...(answer.representatives?.members ?? []).map((m) => m.representativePublication as string));
		}
		expect(seen).toEqual(large.representatives.members.map((m) => m.representativePublication));
		const last = familyAnswer(large, { view: 'summary', limit: FAMILY_DEFAULT_LIMIT, offset: 300 });
		expect(last).not.toHaveProperty('next');
	});

	it('keeps the whole answer in the full view: every field the answer had before, unchanged', () => {
		const answer = familyAnswer(large, { view: 'full', limit: FAMILY_DEFAULT_LIMIT, offset: 50 });
		expect(answer).toMatchObject(large);
		expect(answer.representativesReturned).toBe(391);
		expect(answer.recordsReturned).toBe(782);
		expect(answer.offset).toBe(0);
		expect(answer).not.toHaveProperty('next');
	});

	it('filters members and rows by office, and counts the whole family in `countries`', () => {
		const summary = familyAnswer(large, { view: 'summary', limit: 500, offset: 0, country: 'us' });
		expect(summary.country).toBe('US');
		expect(summary.representativesTotal).toBe(196);
		expect(summary.representatives?.members.every((m) => m.representativePublication?.startsWith('US'))).toBe(true);
		expect(summary.countries).toEqual({ US: 196, EP: 195 });

		const full = familyAnswer(large, { view: 'full', limit: 100, offset: 0, country: 'EP' });
		expect(full.members).toHaveLength(390);
		expect(full.members?.every((row) => row.country === 'EP')).toBe(true);
	});

	it('answers a small family whole in the summary view, with no next page', () => {
		const answer = familyAnswer(family(3), { view: 'summary', limit: FAMILY_DEFAULT_LIMIT, offset: 0 });
		expect(answer.representativesReturned).toBe(3);
		expect(answer.representativesTotal).toBe(3);
		expect(answer).not.toHaveProperty('next');
	});

	it('adds the dossier links and a page of 100 members stays small enough to read in a chat', () => {
		// Every second member is an EP application with a direct Register link (8-digit application number).
		const source = family(391);
		source.representatives.members.forEach((m, i) => {
			if (i % 2 === 1) m.application = `EP${10000000 + i} (A)`;
		});
		const answer = familyAnswer(source, { view: 'summary', limit: FAMILY_DEFAULT_LIMIT, offset: 0 });
		const members = answer.representatives?.members as Array<{ application: string; dossier?: { office: string; url: string } }>;
		expect(members.filter((m) => m.dossier)).toHaveLength(50);
		expect(members[1].dossier).toEqual({
			office: 'EP',
			url: 'https://register.epo.org/application?number=EP10000001&lng=en&tab=doclist',
		});
		expect(members[0]).not.toHaveProperty('dossier');
		expect(Object.keys(answer.dossiers.offices).sort()).toEqual(['EP', 'US']);
		expect(answer.dossiers.global?.url).toBe('https://globaldossier.uspto.gov/result/publication/EP/1000001/1');
		expect(bytes(answer)).toBeLessThan(CHAT_BUDGET);
	});

	it('does not change the family it was given (the value can be the cached entry)', () => {
		const source = family(5);
		const before = JSON.stringify(source);
		familyAnswer(source, { view: 'summary', limit: 2, offset: 1, country: 'US' });
		expect(JSON.stringify(source)).toBe(before);
	});
});

/** `count` EP events; the record date is 2022-01-13 for every one, the event date differs. */
function legal(count: number): LegalResponse {
	return {
		docId: 'EP2784162',
		events: Array.from({ length: count }, (_, i) => ({
			code: 'PLBI',
			date: '2022-01-13',
			country: 'EP',
			text: 'OPPOSITION FILED',
			gazette: { number: null, date: `2015-${String((i % 12) + 1).padStart(2, '0')}-10` },
			effectiveDate: '2015-12-01',
			detail: 'ORIGINAL CODE: 0009260',
		})),
		designatedStates: ['DE', 'FR'],
		extensionStates: [],
	};
}

describe('legal status', () => {
	it('adds eventDate (the gazette date) and keeps `date` (the record date)', () => {
		const payload = legalStatusPayload('EP2784162B1', legal(2));
		expect(payload.events[0]).toMatchObject({
			date: '2022-01-13',
			eventDate: '2015-01-10',
			gazette: { number: null, date: '2015-01-10' },
			effectiveDate: '2015-12-01',
		});
		expect(payload.events[1].eventDate).toBe('2015-02-10');
	});

	it('uses `date` as eventDate when OPS gives no gazette date', () => {
		const data = legal(1);
		data.events[0].gazette = undefined;
		expect(legalStatusPayload('EP1', data).events[0].eventDate).toBe('2022-01-13');
	});

	it('answers one page of events with the totals, and the state lists whole', () => {
		const data = legal(182);
		const first = legalStatusPage('EP2784162B1', data, { limit: LEGAL_STATUS_DEFAULT_LIMIT, offset: 0 });
		expect(first.docId).toBe('EP2784162B1');
		expect(first.events).toHaveLength(LEGAL_STATUS_DEFAULT_LIMIT);
		expect(first.eventsTotal).toBe(182);
		expect(first.eventsReturned).toBe(LEGAL_STATUS_DEFAULT_LIMIT);
		expect(first.designatedStates).toEqual(['DE', 'FR']);
		expect(bytes(first)).toBeLessThan(CHAT_BUDGET);

		const last = legalStatusPage('EP2784162B1', data, { limit: LEGAL_STATUS_DEFAULT_LIMIT, offset: 150 });
		expect(last.eventsReturned).toBe(32);
		expect(last.offset).toBe(150);

		const whole = legalStatusPage('EP2784162B1', data, { limit: 1000, offset: 0 });
		expect(whole.events).toEqual(legalStatusPayload('EP2784162B1', data).events);
	});
});

/** The 38 EPC states of a wide designation. */
const EPC_STATES =
	'AL AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MC MK MT NL NO PL PT RO RS SE SI SK SM TR'.split(' ');

/**
 * A granted EP patent as EP2784162B1 is: one PG25 lapse event for each of 34
 * designated states, renewal fees for the four states it stays in, and the
 * prosecution events. 182 events, as measured on that patent.
 */
function grantedEpLegal(): LegalResponse {
	const kept = ['DE', 'FR', 'GB', 'NL'];
	const lapseText = 'LAPSED IN A CONTRACTING STATE [ANNOUNCED VIA POSTGRANT INFORMATION FROM NATIONAL OFFICE TO EPO]';
	const lapses = EPC_STATES.filter((state) => !kept.includes(state)).map((state) => ({
		code: 'PG25',
		date: '2016-03-02',
		country: 'EP',
		text: lapseText,
		gazette: { number: null, date: '2016-02-26' },
		state,
		effectiveDate: '2015-04-01',
		detail: 'LAPSE BECAUSE OF FAILURE TO SUBMIT A TRANSLATION OF THE DESCRIPTION OR TO PAY THE FEE WITHIN THE PRESCRIBED TIME-LIMIT',
	}));
	const fees = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016].flatMap((year) =>
		kept.map((state) => ({
			code: 'PGFP',
			date: `${year}-04-02`,
			country: 'EP',
			text: 'ANNUAL FEE PAID TO NATIONAL OFFICE  [ANNOUNCED VIA POSTGRANT INFORMATION FROM NATIONAL OFFICE TO EPO]',
			gazette: { number: null, date: `${year}-03-31` },
			state,
			paymentDate: `${year}-03-20`,
			feeYear: year - 2012,
		})),
	);
	const prosecution = legal(182 - lapses.length - fees.length).events;
	return {
		docId: 'EP2784162',
		events: [...fees, ...lapses, ...prosecution],
		designatedStates: EPC_STATES,
		extensionStates: ['BA', 'ME'],
		filingDate: '2013-12-12',
		grantDate: '2015-04-08',
	};
}

describe('in force where (inForceSummary)', () => {
	const today = new Date('2026-11-22T12:00:00Z');

	it('get_legal_status carries the summary of ALL events on every page', () => {
		const data = grantedEpLegal();
		const first = legalStatusPage('EP2784162B1', data, { limit: 50, offset: 0, today });
		const last = legalStatusPage('EP2784162B1', data, { limit: 50, offset: 150, today });
		expect(first.eventsTotal).toBe(182);
		expect(first.inForceSummary).toMatchObject({
			derivedFrom: 'inpadoc_legal_events',
			granted: true,
			expiryDate: '2033-12-12',
			inForce: ['DE', 'FR', 'GB', 'NL'],
			counts: { in_force: 4, lapsed: 34, unknown: 2 },
		});
		expect(first.inForceSummary?.caveat).toContain('not proof that a right is in force');
		expect(last.inForceSummary).toEqual(first.inForceSummary);
		expect(bytes(first)).toBeLessThan(CHAT_BUDGET);
	});

	it('the summary is not in the cached value: the input is not changed', () => {
		const data = grantedEpLegal();
		const before = JSON.stringify(data);
		legalStatusPage('EP2784162B1', data, { today });
		expect(JSON.stringify(data)).toBe(before);
	});

	it('a publication of a different office has no summary', () => {
		expect(legalStatusPage('US10000000B2', { ...legal(3), docId: 'US10000000' }, { today })).not.toHaveProperty('inForceSummary');
	});
});

describe('the legal-status part of get_patent_summary', () => {
	const today = new Date('2026-11-22T12:00:00Z');

	it('before: every event of a granted EP patent is more than 40 KB', () => {
		expect(bytes(legalStatusPayload('EP2784162B1', grantedEpLegal(), { today }))).toBeGreaterThan(40_000);
	});

	it('is compact: the state lists, the in-force summary, the newest 10 events and the totals', () => {
		const data = grantedEpLegal();
		const part = summaryLegalStatus('EP2784162B1', data, { today });
		expect(part.events).toHaveLength(SUMMARY_LEGAL_EVENTS);
		expect(part.events).toEqual(legalStatusPayload('EP2784162B1', data, { today }).events.slice(0, SUMMARY_LEGAL_EVENTS));
		expect(part).toMatchObject({ eventsTotal: 182, eventsReturned: 10, offset: 0, designatedStates: EPC_STATES });
		expect(part.inForceSummary?.states).toHaveLength(38);
		expect(part.inForceSummary?.statesWithoutEvents).toEqual(['BA', 'ME']);
		expect(part.inForceSummary?.counts).toEqual({ in_force: 4, lapsed: 34, unknown: 2 });
		expect(bytes(part)).toBeLessThan(8_000);
	});

	it('the hint names get_legal_status and the offset: a way that every published schema has', () => {
		const part = summaryLegalStatus('EP2784162B1', grantedEpLegal(), { today }) as { hint?: string };
		expect(part.hint).toContain('get_legal_status');
		expect(part.hint).toContain('offset=10');
		expect(part.hint).toContain('The newest 10 of 182 legal events');
	});

	it('a short event list is whole and has no hint', () => {
		const part = summaryLegalStatus('EP1', legal(4), { today });
		expect(part).toMatchObject({ eventsTotal: 4, eventsReturned: 4 });
		expect(part).not.toHaveProperty('hint');
	});
});

/** `count` IFW documents; every third one is a CTNF, every tenth has an XML option too. */
function documents(count: number): ODPDocumentsResponse {
	return {
		count,
		documentBag: Array.from({ length: count }, (_, i) => {
			const documentIdentifier = `JU1LB0MSRXEAP${String(i).padStart(3, '0')}`;
			const base = `https://api.uspto.gov/api/v1/download/applications/13842859/${documentIdentifier}`;
			return {
				applicationNumberText: '13842859',
				documentIdentifier,
				documentCode: i % 3 === 0 ? 'CTNF' : 'IDS',
				documentCodeDescriptionText: 'List of References cited by applicant and considered by examiner',
				officialDate: '2019-03-29T19:11:32.000-0400',
				directionCategory: i % 2 === 0 ? 'OUTGOING' : 'INCOMING',
				downloadOptionBag: [
					{ mimeTypeIdentifier: 'PDF', downloadUrl: `${base}.pdf`, pageTotalQuantity: 4 },
					...(i % 10 === 0 ? [{ mimeTypeIdentifier: 'XML', downloadUrl: `${base}/xmlarchive` }] : []),
				],
			};
		}),
	};
}

describe('cited references (get_bibliography, get_patent_summary, compare_patents)', () => {
	/** A bibliography with `count` cited references; every 10th is examiner-cited, as on EP2784162B1 (588 references, 88 KB). */
	function biblio(count: number) {
		const citedReferences: CitedReference[] = Array.from({ length: count }, (_, i) => ({
			docId: `US2012${String(61_736_527 + i)}`,
			kind: 'P',
			date: '20121212',
			citedBy: i % 10 === 0 ? 'examiner' : 'applicant',
			...(i % 10 === 0 ? { category: 'X', relevantClaims: '1-15' } : {}),
		}));
		return { docId: 'EP2784162B1', title: 'CRISPR', citedReferences };
	}

	it('the default answer holds a page that a chat can read, with the totals and a hint for the rest', () => {
		const whole = biblio(588);
		expect(bytes(whole)).toBeGreaterThan(40_000);
		const answer = withCitedReferencesPage(whole) as Record<string, unknown> & { citedReferences: CitedReference[] };
		expect(bytes(answer)).toBeLessThan(CHAT_BUDGET / 5);
		expect(answer.citedReferences).toHaveLength(CITED_REFERENCES_DEFAULT_LIMIT);
		expect(answer).toMatchObject({
			citedReferencesTotal: 588,
			citedReferencesReturned: CITED_REFERENCES_DEFAULT_LIMIT,
			citedReferencesOffset: 0,
			citedReferencesByCitedBy: { applicant: 529, examiner: 59 },
		});
		// The hint names the new input and a way that a client with an old tool list has.
		expect(answer.citedReferencesHint).toContain('cited_offset=25');
		expect(answer.citedReferencesHint).toContain('patstat_patent');
		// The cached entry is not changed.
		expect(whole.citedReferences).toHaveLength(588);
	});

	it('pages with offset and limit; the last page has no hint', () => {
		const answer = withCitedReferencesPage(biblio(30), { offset: 25, limit: 25 }) as Record<string, unknown> & {
			citedReferences: CitedReference[];
		};
		expect(answer.citedReferences.map((r) => r.docId)[0]).toBe(biblio(30).citedReferences[25].docId);
		expect(answer).toMatchObject({ citedReferencesReturned: 5, citedReferencesOffset: 25 });
		expect(answer.citedReferencesHint).toBeUndefined();
	});

	it('cited_by keeps the references of one party and counts them', () => {
		const answer = withCitedReferencesPage(biblio(588), { citedBy: 'examiner', limit: 100 }) as Record<string, unknown> & {
			citedReferences: CitedReference[];
		};
		expect(answer.citedReferences.every((r) => r.citedBy === 'examiner')).toBe(true);
		expect(answer).toMatchObject({ citedBy: 'examiner', citedReferencesMatched: 59, citedReferencesReturned: 59, citedReferencesTotal: 588 });
	});

	it('the full view and a bibliography without references are given back as they are', () => {
		const whole = biblio(588);
		expect(withCitedReferencesPage(whole, { view: 'full' })).toBe(whole);
		const none = { docId: 'EP1', title: 'x' };
		expect(withCitedReferencesPage(none)).toBe(none);
	});
});

describe('the examiner-references hint of a granted patent (get_bibliography, get_patent_summary, compare_patents)', () => {
	const applicantOnly = (count: number): CitedReference[] =>
		Array.from({ length: count }, (_, i) => ({ docId: `US${7_000_000 + i}`, kind: 'B2', citedBy: 'applicant' as const }));
	const hintOf = (answer: unknown) => (answer as { examinerReferencesHint?: string }).examinerReferencesHint;

	it('EP2549918B1: cited_by="examiner" matched 0, so the hint points to the A or WO publication', () => {
		const answer = withCitedReferencesPage(
			{ docId: 'EP2549918', citedReferences: applicantOnly(12) },
			{ citedBy: 'examiner', publication: 'EP2549918B1' },
		);
		expect(answer).toMatchObject({ citedReferencesMatched: 0, citedReferencesReturned: 0, citedReferencesTotal: 12 });
		const hint = hintOf(answer);
		expect(hint).toContain('EP2549918B1');
		expect(hint).toContain('search report');
		expect(hint).toContain('A publication');
		expect(hint).toContain('WO publication');
		// The way that the hint gives uses only patent_number, which every tool list has.
		expect(hint).toContain('get_bibliography with the patent_number');
		expect(hint).toContain('get_patent_summary or get_family');
		expect(hint).not.toMatch(/cited_|view=/);
		expect(bytes(hint)).toBeLessThan(600);
	});

	it('EP2784162B1: 588 references, all applicant-cited, with no cited_by filter', () => {
		const answer = withCitedReferencesPage({ docId: 'EP2784162B1', citedReferences: applicantOnly(588) });
		expect(answer).toMatchObject({ citedReferencesByCitedBy: { applicant: 588 } });
		expect(hintOf(answer)).toContain('EP2784162B1');
		// The page hint stays: the two hints answer different questions.
		expect((answer as { citedReferencesHint?: string }).citedReferencesHint).toContain('cited_offset=25');
	});

	it('EP3641636B1: no citedReferences at all, and an empty list', () => {
		const none = { docId: 'EP3641636', title: 'x' };
		const answer = withCitedReferencesPage(none, { publication: 'EP3641636B1' });
		expect(answer).toEqual({ ...none, examinerReferencesHint: expect.stringContaining('EP3641636B1') });
		expect(none).not.toHaveProperty('examinerReferencesHint');
		expect(hintOf(withCitedReferencesPage({ docId: 'EP3641636B1', citedReferences: [] }))).toContain('EP3641636B1');
	});

	it('reads the kind from the requested number first, then from docId, in each number format', () => {
		for (const publication of ['EP2549918B1', 'EP.2549918.B1', 'EP 2549918 B2', 'ep2549918b1', 'DE102010001234C5']) {
			expect(hintOf(withCitedReferencesPage({ docId: 'EP2549918' }, { publication })), publication).toBeDefined();
		}
		expect(hintOf(withCitedReferencesPage({ docId: 'EP2549918.B1' }))).toBeDefined();
	});

	it('no hint for an A or WO publication, a number without a kind, a US grant, or when the examiner cited', () => {
		for (const publication of ['EP2549918A1', 'WO2011116344A2', 'EP2549918', 'US7722129B2', 'not a number']) {
			const none = { docId: 'x' };
			expect(withCitedReferencesPage(none, { publication }), publication).toBe(none);
			expect(hintOf(withCitedReferencesPage({ citedReferences: applicantOnly(3) }, { publication })), publication).toBeUndefined();
		}
		const examiner: CitedReference[] = [...applicantOnly(3), { docId: 'WO2008001', citedBy: 'examiner', category: 'X' }];
		expect(hintOf(withCitedReferencesPage({ docId: 'EP2549918B1', citedReferences: examiner }))).toBeUndefined();
		// The filter does not change the fact: the examiner cited one reference.
		expect(hintOf(withCitedReferencesPage({ docId: 'EP2549918B1', citedReferences: examiner }, { citedBy: 'applicant' }))).toBeUndefined();
	});

	it('the full view is given back as it is (examiner_baseline reads it)', () => {
		const whole = { docId: 'EP2549918B1', citedReferences: applicantOnly(3) };
		expect(withCitedReferencesPage(whole, { view: 'full', publication: 'EP2549918B1' })).toBe(whole);
	});
});

describe('the family part of get_patent_summary', () => {
	/**
	 * The family part before the cut, built by the functions that build it in
	 * the tool: a simple family of `applications` members (the first 18 have an
	 * A1 and a B1, as on EP3928688: 60 members, 78 rows) in an extended family
	 * that has 30 more members.
	 */
	function summaryFamilyPart(applications: number) {
		const offices = ['US', 'EP', 'JP', 'CN', 'KR', 'AU'];
		const app = (i: number, kinds: string[]) => ({ office: offices[i % offices.length], number: String(3_000_000 + i), kinds });
		const own = Array.from({ length: applications }, (_, i) => app(i, i < 18 ? ['A1', 'B1'] : ['A1']));
		const others = Array.from({ length: 30 }, (_, i) => app(1000 + i, ['A1', 'B1']));
		const simple: EquivalentsFamilyData = {
			docId: 'EP3928688',
			familyMembers: own.flatMap((a) => a.kinds.map((kind) => ({ docId: `${a.office}${a.number}.${kind}`, country: a.office, docNumber: a.number, kind }))),
			totalCount: own.reduce((n, a) => n + a.kinds.length, 0),
		};
		const all = [...own, ...others];
		const extendedRows = all.flatMap((a) =>
			a.kinds.map((kind) => ({
				country: a.office,
				number: a.number,
				kind,
				date: '20200101',
				refType: 'publication',
				publication: `${a.office}${a.number}${kind}`,
				docdbApplication: null,
			}))
		) as unknown as FamilyMember[];
		const representatives: FamilyRepresentatives = {
			rule: REPRESENTATIVE_PUBLICATION_RULE,
			members: all.map((a) => ({
				application: `${a.office}${a.number} (A)`,
				representativePublication: `${a.office}${a.number}${a.kinds.at(-1)}`,
				isGrant: a.kinds.includes('B1'),
				publications: a.kinds.map((kind) => `${a.office}${a.number}${kind}`),
			})),
			note: 'One entry per family member.',
		};
		return attachRepresentatives(attachCoverage(simple, extendedRows), representatives);
	}

	it('before: the family part of a large family is too large for a summary', () => {
		const whole = summaryFamilyPart(60);
		expect(whole.familyMembers).toHaveLength(78);
		expect(whole.representatives?.members).toHaveLength(60);
		expect(bytes(whole)).toBeGreaterThan(15_000);
	});

	it('is compact: the first members and rows, the true totals, the coverage block whole', () => {
		const whole = summaryFamilyPart(60);
		const part = summaryFamily(whole, 'EP3928688B1');
		expect(bytes(part)).toBeLessThan(8_000);
		expect(part.familyMembers).toEqual(whole.familyMembers.slice(0, SUMMARY_FAMILY_PUBLICATIONS));
		expect(part.representatives?.members).toEqual(whole.representatives?.members.slice(0, SUMMARY_FAMILY_MEMBERS));
		expect(part).toMatchObject({
			docId: 'EP3928688',
			totalCount: 78,
			familyMembersTotal: 78,
			familyMembersReturned: SUMMARY_FAMILY_PUBLICATIONS,
			representativesTotal: 60,
			representativesReturned: SUMMARY_FAMILY_MEMBERS,
		});
		// The coverage block and the notes are those of the whole family.
		expect(whole.extendedFamily).toBeDefined();
		expect(part.extendedFamily).toBe(whole.extendedFamily);
		expect(part.representatives?.note).toBe(whole.representatives?.note);
		expect(part.representatives?.rule).toBe(REPRESENTATIVE_PUBLICATION_RULE);
		// The value given is not changed.
		expect(whole.familyMembers).toHaveLength(78);
		expect(whole.representatives?.members).toHaveLength(60);
	});

	it('the hint names get_family with patent_number only: a way that every published schema has', () => {
		const part = summaryFamily(summaryFamilyPart(60), 'EP3928688B1') as { hint?: string };
		expect(part.hint).toContain('The first 10 of 78 publications and the first 20 of 60 members');
		expect(part.hint).toContain('get_family with patent_number "EP3928688B1"');
		expect(part.hint).toContain('get_patent_family');
		expect(part.hint).not.toMatch(/limit=|offset=|view=|country=/);
	});

	it('a small family is whole and has no hint', () => {
		const whole = summaryFamilyPart(5);
		const part = summaryFamily(whole, 'EP3928688B1');
		expect(part).toMatchObject({ ...whole, familyMembersTotal: 10, familyMembersReturned: 10, representativesTotal: 5, representativesReturned: 5 });
		expect(part).not.toHaveProperty('hint');
	});

	it('a family without the representatives block (the extended read failed) is cut on its rows only', () => {
		const rows = Array.from({ length: 48 }, (_, i) => ({ docId: `EP${3_000_000 + i}.A1`, country: 'EP', docNumber: String(3_000_000 + i), kind: 'A1' }));
		const part = summaryFamily({ docId: 'EP3766408', familyMembers: rows, totalCount: 48 }, 'EP3766408B1') as Record<string, unknown> & { hint?: string };
		expect(part).toMatchObject({ familyMembersTotal: 48, familyMembersReturned: SUMMARY_FAMILY_PUBLICATIONS, totalCount: 48 });
		expect(part).not.toHaveProperty('representatives');
		expect(part).not.toHaveProperty('representativesTotal');
		expect(part.hint).toContain('The first 10 of 48 publications of the simple family');
	});
});

describe('documentsAnswer', () => {
	const data = documents(688);
	const base = { applicationNumber: '13842859', limit: DOCUMENTS_DEFAULT_LIMIT, offset: 0, includeDownloadOptions: false };

	it('answers one page without the download URLs, with the totals and the code counts', () => {
		const answer = documentsAnswer(data, base);
		expect(answer.total).toBe(688);
		expect(answer.matched).toBe(688);
		expect(answer.returned).toBe(DOCUMENTS_DEFAULT_LIMIT);
		expect(answer.documents).toHaveLength(DOCUMENTS_DEFAULT_LIMIT);
		expect(answer.documentCodes).toEqual({ IDS: 458, CTNF: 230 });
		expect(answer.documents[0]).toEqual({
			documentIdentifier: 'JU1LB0MSRXEAP000',
			documentCode: 'CTNF',
			description: 'List of References cited by applicant and considered by examiner',
			officialDate: '2019-03-29T19:11:32.000-0400',
			direction: 'OUTGOING',
			pageCount: 4,
		});
		expect(bytes(answer)).toBeLessThan(CHAT_BUDGET);
	});

	it('applies the filters before the page: `matched` counts the filtered documents', () => {
		const answer = documentsAnswer(data, { ...base, documentCode: 'ctnf', direction: 'OUTGOING', limit: 10, offset: 10 });
		expect(answer.total).toBe(688);
		expect(answer.matched).toBe(115);
		expect(answer.returned).toBe(10);
		expect(answer.offset).toBe(10);
		expect(answer.documents.every((d) => d.documentCode === 'CTNF' && d.direction === 'OUTGOING')).toBe(true);
	});

	it('returns every document with its downloadOptionBag on request: the answer as it was before', () => {
		const answer = documentsAnswer(data, { ...base, limit: 1000, includeDownloadOptions: true });
		expect(answer.returned).toBe(688);
		expect(answer.documents.map((d) => d.downloadOptionBag)).toEqual(data.documentBag.map((d) => d.downloadOptionBag));
	});
});

/** A file wrapper with long lists, as ODP serves a heavily continued application. */
function wrapper(): ODPSearchResponse {
	const rows = (count: number, row: (i: number) => Record<string, unknown>) => Array.from({ length: count }, (_, i) => row(i));
	return {
		count: 1,
		requestIdentifier: 'req-1',
		patentFileWrapperDataBag: [
			{
				applicationNumberText: '13842859',
				applicationMetaData: { patentNumber: '10266850', inventionTitle: 'RNA-directed target DNA modification' },
				eventDataBag: rows(301, (i) => ({ eventCode: 'M1552', eventDate: '2026-10-20', eventDescriptionText: `Event ${i}` })),
				childContinuityBag: rows(135, (i) => ({ childApplicationNumberText: String(15925544 + i) })),
				parentContinuityBag: rows(2, (i) => ({ parentApplicationNumberText: String(61652086 + i) })),
				assignmentBag: rows(4, (i) => ({ reelNumber: i })),
				recordAttorney: {
					customerNumberCorrespondenceData: { patronIdentifier: 1 },
					attorneyBag: rows(40, (i) => ({ registrationNumber: String(i) })),
					powerOfAttorneyBag: rows(44, (i) => ({ registrationNumber: String(i) })),
				},
				patentTermAdjustmentData: {
					adjustmentTotalQuantity: 0,
					patentTermAdjustmentHistoryDataBag: rows(300, (i) => ({ eventSequenceNumber: i })),
				},
			},
		],
	};
}

describe('fileWrapperAnswer', () => {
	it('cuts the long lists in the summary view and names each one with its total and its tool', () => {
		const source = wrapper();
		const before = JSON.stringify(source);
		const answer = fileWrapperAnswer(source, 'summary');
		const record = answer.patentFileWrapperDataBag[0] as Record<string, any>;

		expect(answer.view).toBe('summary');
		expect(answer.count).toBe(1);
		expect(record.applicationMetaData).toEqual(source.patentFileWrapperDataBag[0].applicationMetaData);
		expect(record.eventDataBag).toHaveLength(10);
		expect(record.eventDataBag[0].eventDescriptionText).toBe('Event 0');
		expect(record.childContinuityBag).toHaveLength(10);
		expect(record.parentContinuityBag).toHaveLength(2);
		expect(record.assignmentBag).toHaveLength(4);
		expect(record.recordAttorney.attorneyBag).toHaveLength(3);
		expect(record.recordAttorney.powerOfAttorneyBag).toHaveLength(3);
		expect(record.recordAttorney.customerNumberCorrespondenceData).toEqual({ patronIdentifier: 1 });
		expect(record.patentTermAdjustmentData).toEqual({ adjustmentTotalQuantity: 0, patentTermAdjustmentHistoryDataBag: [] });
		expect('truncated' in answer && answer.truncated).toEqual([
			{ path: 'eventDataBag', total: 301, returned: 10, tool: 'get_transactions' },
			{ path: 'childContinuityBag', total: 135, returned: 10, tool: 'get_continuity' },
			{ path: 'recordAttorney.attorneyBag', total: 40, returned: 3, tool: 'get_attorney' },
			{ path: 'recordAttorney.powerOfAttorneyBag', total: 44, returned: 3, tool: 'get_attorney' },
			{
				path: 'patentTermAdjustmentData.patentTermAdjustmentHistoryDataBag',
				total: 300,
				returned: 0,
				tool: 'get_patent_term_adjustment',
			},
		]);
		// The wrapper can be the cached entry's copy that enrichment also writes to.
		expect(JSON.stringify(source)).toBe(before);
	});

	it('returns the whole record in the full view', () => {
		const source = wrapper();
		const answer = fileWrapperAnswer(source, 'full');
		expect(answer).toEqual({ view: 'full', ...source });
		expect(answer).not.toHaveProperty('truncated');
	});

	it('says nothing was cut when the record is small', () => {
		const answer = fileWrapperAnswer(
			{ count: 1, patentFileWrapperDataBag: [{ applicationNumberText: '16123456', eventDataBag: [{ eventCode: 'A' }] }] },
			'summary'
		);
		expect('truncated' in answer && answer.truncated).toEqual([]);
		expect((answer.patentFileWrapperDataBag[0] as Record<string, any>).eventDataBag).toHaveLength(1);
	});
});

describe('the tool schemas', () => {
	const byName = new Map(officeTools().map((definition) => [definition.name, definition]));
	const parse = (name: string, input: Record<string, unknown>) => byName.get(name)!.input.parse(input) as Record<string, unknown>;

	it('default to the bounded answer and accept the parameter that returns the rest', () => {
		expect(parse('get_family', { patent_number: 'EP2784162B1' })).toMatchObject({ view: 'summary', limit: 100, offset: 0 });
		expect(parse('get_family', { patent_number: 'EP2784162B1', view: 'full', country: 'US' })).toMatchObject({ view: 'full', country: 'US' });
		expect(parse('get_legal_status', { patent_number: 'EP2784162B1' })).toMatchObject({ limit: 50, offset: 0 });
		expect(parse('get_application_documents', { application_number: '13842859' })).toMatchObject({
			limit: 100,
			offset: 0,
			include_download_options: false,
		});
		expect(parse('get_us_application', { application_number: '13842859' })).toMatchObject({ view: 'summary' });
		expect(parse('get_us_grant', { patent_number: 'US10266850', view: 'full' })).toMatchObject({ view: 'full' });
		expect(parse('get_bibliography', { patent_number: 'EP2784162B1' })).toMatchObject({
			view: 'summary',
			cited_limit: CITED_REFERENCES_DEFAULT_LIMIT,
			cited_offset: 0,
		});
		expect(parse('get_bibliography', { patent_number: 'EP2784162B1', cited_by: 'examiner', view: 'full' })).toMatchObject({
			cited_by: 'examiner',
			view: 'full',
		});
	});

	it('say in the description what the default answer leaves out', () => {
		expect(byName.get('get_family')!.description).toContain('view="full"');
		expect(byName.get('get_us_application')!.description).toContain('view="full"');
		expect(byName.get('get_us_grant')!.description).toContain('view="full"');
		expect(byName.get('get_legal_status')!.description).toContain('eventDate');
		expect(byName.get('get_application_documents')!.description).toContain('include_download_options');
		expect(byName.get('get_bibliography')!.description).toContain('cited_offset');
		expect(byName.get('get_patent_summary')!.description).toContain('citedReferencesTotal');
	});
});
