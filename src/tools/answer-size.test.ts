/*---------------------------------------------------------------------------------------------
 *  Bounded default answers (./answer-size.ts): the default answer of a large
 *  family, event list, document list and file wrapper is small enough to read
 *  in a chat, it states the true totals, and a parameter returns the rest.
 *--------------------------------------------------------------------------------------------*/

import { describe, expect, it } from 'vitest';
import type { FamilyResponse, LegalResponse } from '../ops/types.js';
import type { ODPDocumentsResponse } from '../uspto-odp/documents.js';
import type { ODPSearchResponse } from '../uspto-odp/patent-search.js';
import {
	DOCUMENTS_DEFAULT_LIMIT,
	FAMILY_DEFAULT_LIMIT,
	LEGAL_STATUS_DEFAULT_LIMIT,
	documentsAnswer,
	familyAnswer,
	fileWrapperAnswer,
	legalStatusPage,
	legalStatusPayload,
} from './answer-size.js';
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
	});

	it('say in the description what the default answer leaves out', () => {
		expect(byName.get('get_family')!.description).toContain('view="full"');
		expect(byName.get('get_us_application')!.description).toContain('view="full"');
		expect(byName.get('get_us_grant')!.description).toContain('view="full"');
		expect(byName.get('get_legal_status')!.description).toContain('eventDate');
		expect(byName.get('get_application_documents')!.description).toContain('include_download_options');
	});
});
