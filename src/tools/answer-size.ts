/*---------------------------------------------------------------------------------------------
 *  Bounded default answers for the tools whose whole answer is too large to
 *  read in a chat (get_family, get_legal_status, get_application_documents,
 *  get_us_application / get_us_grant, the cited references of
 *  get_bibliography and get_patent_summary, and the family part of
 *  get_patent_summary).
 *
 *  Measured on the CRISPR family (EP2784162B1, US application 13/842,859),
 *  compact JSON: get_family 236 KB, get_application_documents 263 KB,
 *  get_us_application 223 KB, get_legal_status 41 KB. An MCP client writes an
 *  answer of that size to a file and the model does not read it.
 *
 *  The pattern is the one examiner_baseline uses: a bounded default, the true
 *  totals beside it, and a parameter that returns the rest. Every function
 *  here is pure and slices the value AFTER the cache read, so the cached
 *  entries keep the whole data and no shape version changes.
 *--------------------------------------------------------------------------------------------*/

import { deriveInForceSummary } from '../ops/in-force.js';
import type { CitedReference, FamilyResponse, LegalEvent, LegalResponse } from '../ops/types.js';
import { DOSSIER_NOTE, dossierLink, dossierOffices, globalDossierLink } from '../dossier-links.js';
import { parsePublicationNumber } from '../patent-number.js';
import { isGrantKind, type FamilyRepresentatives, type RepresentativeMember } from '../representative-publication.js';
import type { ODPDocumentRecord, ODPDocumentsResponse } from '../uspto-odp/documents.js';
import type { ODPApplicationRecord, ODPSearchResponse } from '../uspto-odp/patent-search.js';

/** The largest page a caller can ask for, on every paged tool here. */
export const ANSWER_MAX_LIMIT = 1000;

/** The first `limit` rows after `offset`. */
function page<T>(rows: readonly T[], limit: number, offset: number): T[] {
	return rows.slice(offset, offset + limit);
}

/** Count rows by a key, largest count first, then by key. */
function countBy<T>(rows: readonly T[], keyOf: (row: T) => string | null | undefined): Record<string, number> {
	const counts = new Map<string, number>();
	for (const row of rows) {
		const key = keyOf(row);
		if (!key) continue;
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return Object.fromEntries([...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

// ============================================================================
// get_family
// ============================================================================

export const FAMILY_DEFAULT_LIMIT = 100;
export type FamilyView = 'summary' | 'full';

/** Each option that is absent takes the default of the tool's schema. */
export interface FamilyAnswerOptions {
	view?: FamilyView;
	limit?: number;
	offset?: number;
	/** Two-letter office code; only the members and rows of that office. */
	country?: string;
}

/** The office of a family member: the country code of its number. */
function officeOfRepresentative(member: RepresentativeMember): string | null {
	const number = member.representativePublication ?? member.application ?? member.publications[0];
	const match = typeof number === 'string' ? /^[A-Za-z]{2}/.exec(number) : null;
	return match ? match[0].toUpperCase() : null;
}

/** The member with the direct link to its file at its office, when one exists. A new object: the cached entry is not changed. */
function withDossier(member: RepresentativeMember): RepresentativeMember & { dossier?: { office: string; url: string } } {
	const link = dossierLink(member);
	return link?.deepLink ? { ...member, dossier: { office: link.office, url: link.url } } : member;
}

/**
 * The get_family answer.
 *
 * `summary` (the default): the member list (`representatives.members`, one
 * entry per application) as one page, no row list. `full`: the answer as it
 * was before the bounded default, every member and every row. Both carry
 * `countries` (members per office, the whole family) and the totals, so a
 * reader of one page knows the size of the family and where it is.
 *
 * Dossier links (../dossier-links.ts) are added here, after the cache read:
 * each member that has a direct link to its file at its office carries
 * `dossier: { office, url }`, and `dossiers` says once per office what that
 * page shows, gives the search page for a member without a direct link, and
 * gives one Global Dossier link for the whole family. The phrases are per
 * office and not per member, because a page of 100 members must stay small
 * enough to read in a chat.
 */
export function familyAnswer(family: FamilyResponse, options: FamilyAnswerOptions = {}) {
	const view = options.view ?? 'summary';
	const limit = options.limit ?? FAMILY_DEFAULT_LIMIT;
	const country = options.country?.toUpperCase();
	// A hosted copy or an older cached entry can lack either list: it then counts as empty.
	const allMembers = family.representatives?.members ?? [];
	const allRows = family.members ?? [];
	const matched = country ? allMembers.filter((m) => officeOfRepresentative(m) === country) : allMembers;
	const matchedRows = country ? allRows.filter((row) => row.country?.toUpperCase() === country) : allRows;
	const full = view === 'full';
	const offset = full ? 0 : (options.offset ?? 0);
	const members = (full ? matched : page(matched, limit, offset)).map(withDossier);
	const rows = full ? matchedRows : [];
	const global = globalDossierLink(allMembers);

	const { members: _rowList, representatives, ...rest } = family;
	return {
		...rest,
		view,
		...(country ? { country } : {}),
		countries: countBy(allMembers, officeOfRepresentative),
		...(full && family.members ? { members: rows } : {}),
		...(representatives ? { representatives: { ...representatives, members } } : {}),
		representativesTotal: matched.length,
		representativesReturned: members.length,
		offset,
		recordsTotal: matchedRows.length,
		recordsReturned: rows.length,
		dossiers: {
			note:
				DOSSIER_NOTE +
				' A member with `dossier` has a direct link to its file; `offices` says what that page shows. ' +
				'A member without `dossier` has no direct link: use `offices[<office>].searchUrl`, or `global`. ' +
				'An office that is not in `offices` has no link here.',
			offices: dossierOffices(Object.keys(countBy(members, officeOfRepresentative))),
			...(global ? { global } : {}),
		},
		...(offset + members.length < matched.length
			? {
					next:
						`This answer holds ${members.length} of ${matched.length} family members (applications). ` +
						`Call again with offset=${offset + members.length} for the next page, with country=<office> for one office, ` +
						'or with view="full" for every member and every row.',
				}
			: {}),
	};
}

// ============================================================================
// get_legal_status
// ============================================================================

export const LEGAL_STATUS_DEFAULT_LIMIT = 50;

/**
 * One legal event with `eventDate`: the date of the event itself (OPS L007EP,
 * which the payload already carries as `gazette.date`). `date` is the date the
 * EPO created or last changed the RECORD (L019EP) and can be years later: an
 * agent that reads `date` as the event date reports a 2015 grant as a 2026
 * event. Where OPS gives no L007EP, `eventDate` repeats `date`.
 */
export function withEventDate<E extends Pick<LegalEvent, 'date' | 'gazette'>>(event: E): E & { eventDate: string } {
	return { ...event, eventDate: event.gazette?.date || event.date };
}

/**
 * The legal-status payload: every event with `eventDate`, the state lists at
 * the top level and, for an EP publication, `inForceSummary`: the status per
 * state derived from the events (../ops/in-force.ts). The summary depends on
 * the date of the call, so it is computed here, after the cache read, and is
 * never in a cached payload. Shared by get_legal_status and get_patent_summary.
 */
export function legalStatusPayload(docId: string, data: LegalResponse, options: { today?: Date } = {}) {
	const events = data.events.map(withEventDate);
	const inForceSummary = deriveInForceSummary({
		docId,
		events,
		designatedStates: data.designatedStates ?? [],
		extensionStates: data.extensionStates ?? [],
		filingDate: data.filingDate,
		grantDate: data.grantDate,
		today: options.today,
	});
	return {
		docId,
		events,
		designatedStates: data.designatedStates,
		extensionStates: data.extensionStates,
		...(inForceSummary ? { inForceSummary } : {}),
	};
}

/** One page of the legal-status payload, with the totals. The state lists and the in-force summary are always whole. */
export function legalStatusPage(
	docId: string,
	data: LegalResponse,
	options: { limit?: number; offset?: number; today?: Date } = {},
) {
	const whole = legalStatusPayload(docId, data, { today: options.today });
	const offset = options.offset ?? 0;
	const events = page(whole.events, options.limit ?? LEGAL_STATUS_DEFAULT_LIMIT, offset);
	return {
		...whole,
		events,
		eventsTotal: whole.events.length,
		eventsReturned: events.length,
		offset,
	};
}

/** The number of legal events in the legal-status part of get_patent_summary. */
export const SUMMARY_LEGAL_EVENTS = 10;

/**
 * The legal-status part of get_patent_summary: the state lists, the in-force
 * summary and the newest events only. A granted EP patent has one lapse event
 * for each designated state, and the whole list made the summary 25 to 30 KB
 * (measured on EP2784162B1). The rest of the events is get_legal_status, whose
 * `limit` and `offset` are in every published schema of that tool.
 */
export function summaryLegalStatus(docId: string, data: LegalResponse, options: { today?: Date } = {}) {
	const part = legalStatusPage(docId, data, { limit: SUMMARY_LEGAL_EVENTS, offset: 0, today: options.today });
	if (part.eventsReturned >= part.eventsTotal) return part;
	return {
		...part,
		hint:
			`The newest ${part.eventsReturned} of ${part.eventsTotal} legal events. For the other events, call get_legal_status ` +
			`with patent_number "${docId}" and offset=${part.eventsReturned} (or a higher limit). ` +
			(part.inForceSummary ? '`inForceSummary` is computed from all the events.' : 'The state lists are computed from all the events.'),
	};
}

// ============================================================================
// get_bibliography / get_patent_summary: cited references
// ============================================================================

/**
 * The number of cited references in the default get_bibliography answer. A
 * search report can cite hundreds of documents: EP2784162B1 has 588 cited
 * references, 88 KB of the 92 KB bibliography (measured 2026-11-22).
 */
export const CITED_REFERENCES_DEFAULT_LIMIT = 25;
/** The number of cited references in the bibliography part of get_patent_summary. */
export const SUMMARY_CITED_REFERENCES = 10;

export type CitedBy = 'examiner' | 'applicant';

export interface CitedReferencesOptions {
	/** `full`: every cited reference, no page and no hint (an in-process caller such as examiner_baseline). */
	view?: 'summary' | 'full';
	limit?: number;
	offset?: number;
	/** Only the references that this party cited. */
	citedBy?: CitedBy;
	/**
	 * The publication number that the caller asked for, with its kind code. The
	 * `docId` of an OPS bibliography can come without the kind, so the kind is
	 * read from this number first.
	 */
	publication?: string;
}

/**
 * The hint for a granted patent that has no examiner-cited reference, or
 * undefined when the hint does not apply.
 *
 * The search report is a part of the A publication (or of the WO publication
 * for a Euro-PCT application), and OPS gives the references of each publication
 * separately. Thus the B publication frequently has no examiner reference:
 * EP2549918B1 has none with cited_by="examiner", EP3641636B1 has no cited
 * references, and all 588 references of EP2784162B1 are applicant-cited
 * (measured 2026-11-22). Without the hint an agent reports "the examiner cited
 * nothing", which is wrong.
 *
 * Not for a US grant: the USPTO prints the references on the grant itself.
 * The hint uses only `patent_number`, which every tool list has.
 */
function examinerReferencesHint(publication: string | undefined, examinerCited: number): string | undefined {
	if (examinerCited > 0 || !publication) return undefined;
	const parsed = parsePublicationNumber(publication);
	if (!parsed || parsed.country === 'US' || !isGrantKind(parsed.kind)) return undefined;
	return (
		`This publication (${publication}, a granted patent) has no examiner-cited reference. That does not mean that the examiner ` +
		'cited nothing: the search report (the examiner X/Y/A references) is usually on the A publication (A1, A2 or A3) or on the ' +
		'WO publication of the same application. Call get_bibliography with the patent_number of that publication; ' +
		'get_patent_summary or get_family names the publications of the application.'
	);
}

/**
 * A bibliography with one page of its cited references, the totals and the
 * counts per citing party (`citedReferencesByCitedBy`, over every reference).
 * The value given is not changed: the page is cut after the cache read, so the
 * cached entry keeps every reference and no shape version changes.
 *
 * The hint names `cited_offset` and also `patstat_patent`, which every tool
 * list has had (a client can hold a tool list from before `cited_offset`).
 *
 * A granted patent (not US) without an examiner-cited reference also gets
 * `examinerReferencesHint` (see the function of that name), with or without
 * cited references. All other bibliographies without cited references, and
 * the `full` view, are given back as they are.
 */
export function withCitedReferencesPage<B extends { docId?: string; citedReferences?: CitedReference[] }>(
	biblio: B,
	options: CitedReferencesOptions = {},
) {
	if (options.view === 'full') return biblio;
	const all = Array.isArray(biblio.citedReferences) ? biblio.citedReferences : [];
	const publication = options.publication ?? biblio.docId;
	const examinerHint = examinerReferencesHint(publication, all.filter((r) => r.citedBy === 'examiner').length);
	if (all.length === 0) return examinerHint ? { ...biblio, examinerReferencesHint: examinerHint } : biblio;
	const matched = options.citedBy ? all.filter((r) => r.citedBy === options.citedBy) : all;
	const offset = options.offset ?? 0;
	const rows = page(matched, options.limit ?? CITED_REFERENCES_DEFAULT_LIMIT, offset);
	const more = offset + rows.length < matched.length;
	const number = biblio.docId ? ` "${biblio.docId}"` : '';
	return {
		...biblio,
		citedReferences: rows,
		citedReferencesTotal: all.length,
		...(options.citedBy ? { citedBy: options.citedBy, citedReferencesMatched: matched.length } : {}),
		citedReferencesReturned: rows.length,
		citedReferencesOffset: offset,
		citedReferencesByCitedBy: countBy(all, (r) => r.citedBy),
		...(more
			? {
					citedReferencesHint:
						`This answer holds ${rows.length} of ${matched.length} cited references. For the next page, call get_bibliography ` +
						`with patent_number${number} and cited_offset=${offset + rows.length} (cited_limit up to ${ANSWER_MAX_LIMIT}; ` +
						'cited_by="examiner" for the examiner-cited references only). If get_bibliography has no cited_offset input in ' +
						'your tool list, patstat_patent gives every backward citation of the patent with its origin.',
				}
			: {}),
		...(examinerHint ? { examinerReferencesHint: examinerHint } : {}),
	};
}

// ============================================================================
// get_patent_summary: the family part
// ============================================================================

/** The number of family members (applications) in the family part of get_patent_summary. */
export const SUMMARY_FAMILY_MEMBERS = 20;
/**
 * The number of publication rows (`familyMembers`) in the family part of
 * get_patent_summary. Fewer than the members: each member already lists its
 * publications, so the rows repeat them. The list stays because a client
 * reads it (the CLI prints the first 8 rows).
 */
export const SUMMARY_FAMILY_PUBLICATIONS = 10;

/** The family part of get_patent_summary before the cut: the simple family with its coverage and representatives blocks. */
interface SummaryFamilyInput {
	docId?: string;
	familyMembers?: unknown[];
	representatives?: FamilyRepresentatives;
}

/**
 * The family part of get_patent_summary: the first members
 * (`representatives.members`, one entry per application) and the first
 * publication rows (`familyMembers`) of the simple family, with the true
 * totals. A large family made this part 25 to 30 KB (EP3766408 and EP3928688:
 * 48 to 78 rows and 40 to 60 members, measured 2026-11-22).
 *
 * All other fields stay whole: `totalCount`, the `extendedFamily` coverage
 * block and the note of `representatives` (written from all the members). The
 * value given is not changed and nothing here is cached.
 *
 * The hint names get_family and get_patent_family with `patent_number` only,
 * the one input that these tools have in every tool list.
 */
export function summaryFamily<F extends SummaryFamilyInput>(family: F, docId: string) {
	const rows = family.familyMembers ?? [];
	const members = family.representatives?.members ?? [];
	const keptRows = rows.slice(0, SUMMARY_FAMILY_PUBLICATIONS);
	const keptMembers = members.slice(0, SUMMARY_FAMILY_MEMBERS);
	const cut = keptRows.length < rows.length || keptMembers.length < members.length;
	return {
		...family,
		...(family.familyMembers ? { familyMembers: keptRows } : {}),
		...(family.representatives ? { representatives: { ...family.representatives, members: keptMembers } } : {}),
		familyMembersTotal: rows.length,
		familyMembersReturned: keptRows.length,
		...(family.representatives ? { representativesTotal: members.length, representativesReturned: keptMembers.length } : {}),
		...(cut
			? {
					hint:
						`The first ${keptRows.length} of ${rows.length} publications` +
						(family.representatives ? ` and the first ${keptMembers.length} of ${members.length} members (applications)` : '') +
						` of the simple family. For all of them, call get_family with patent_number "${docId}": it gives the extended ` +
						'INPADOC family, one page of members with the totals and the count per office. get_patent_family with the same ' +
						'patent_number gives the simple family only.',
				}
			: {}),
	};
}

// ============================================================================
// get_application_documents
// ============================================================================

export const DOCUMENTS_DEFAULT_LIMIT = 100;

export interface DocumentsAnswerOptions {
	applicationNumber: string;
	documentCode?: string;
	direction?: string;
	limit: number;
	offset: number;
	includeDownloadOptions: boolean;
}

/**
 * The IFW document list: one page of compact rows.
 *
 * `downloadOptionBag` is half the bytes of the whole list and an agent does not
 * need it (read_application_document takes the documentIdentifier), so a row
 * carries it only on request. `documentCodes` counts every document of the
 * application by code, so a reader of one page knows what a filter would find.
 */
export function documentsAnswer(data: ODPDocumentsResponse, options: DocumentsAnswerOptions) {
	let docs: ODPDocumentRecord[] = data.documentBag;
	if (options.documentCode) {
		const wanted = options.documentCode.toUpperCase();
		docs = docs.filter((d) => d.documentCode?.toUpperCase() === wanted);
	}
	if (options.direction) {
		docs = docs.filter((d) => d.directionCategory === options.direction);
	}
	const rows = page(docs, options.limit, options.offset);
	return {
		applicationNumber: options.applicationNumber,
		total: data.count,
		matched: docs.length,
		returned: rows.length,
		offset: options.offset,
		documentCodes: countBy(data.documentBag, (d) => d.documentCode),
		documents: rows.map((d) => ({
			documentIdentifier: d.documentIdentifier,
			documentCode: d.documentCode,
			description: d.documentCodeDescriptionText,
			officialDate: d.officialDate,
			direction: d.directionCategory,
			pageCount: d.downloadOptionBag?.find((o) => o.mimeTypeIdentifier === 'PDF')?.pageTotalQuantity,
			...(options.includeDownloadOptions ? { downloadOptionBag: d.downloadOptionBag } : {}),
		})),
	};
}

// ============================================================================
// get_us_application / get_us_grant
// ============================================================================

export type FileWrapperView = 'summary' | 'full';

/**
 * The file-wrapper lists a summary cuts, with the number of rows it keeps and
 * the tool that serves the whole list. A path with a dot is a list inside an
 * object of the record.
 */
export const FILE_WRAPPER_SUMMARY_CAPS: ReadonlyArray<{ path: string; keep: number; tool: string }> = [
	{ path: 'eventDataBag', keep: 10, tool: 'get_transactions' },
	{ path: 'childContinuityBag', keep: 10, tool: 'get_continuity' },
	{ path: 'parentContinuityBag', keep: 10, tool: 'get_continuity' },
	{ path: 'assignmentBag', keep: 5, tool: 'get_assignments' },
	{ path: 'foreignPriorityBag', keep: 10, tool: 'get_foreign_priority' },
	{ path: 'recordAttorney.attorneyBag', keep: 3, tool: 'get_attorney' },
	{ path: 'recordAttorney.powerOfAttorneyBag', keep: 3, tool: 'get_attorney' },
	{
		path: 'patentTermAdjustmentData.patentTermAdjustmentHistoryDataBag',
		keep: 0,
		tool: 'get_patent_term_adjustment',
	},
];

/** One list a summary cut: where it is, how many rows it has, how many the answer holds, and the tool for all of them. */
export interface TruncatedSection {
	path: string;
	total: number;
	returned: number;
	tool: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One record with its long lists cut; the record given is not changed. */
function summarizeRecord(record: ODPApplicationRecord, truncated: TruncatedSection[]): ODPApplicationRecord {
	const out: Record<string, unknown> = { ...record };
	for (const cap of FILE_WRAPPER_SUMMARY_CAPS) {
		const [head, tail] = cap.path.split('.');
		if (tail === undefined) {
			const list = out[head];
			if (Array.isArray(list) && list.length > cap.keep) {
				out[head] = list.slice(0, cap.keep);
				truncated.push({ path: cap.path, total: list.length, returned: cap.keep, tool: cap.tool });
			}
			continue;
		}
		const parent = out[head];
		if (!isRecord(parent)) continue;
		const list = parent[tail];
		if (Array.isArray(list) && list.length > cap.keep) {
			out[head] = { ...parent, [tail]: list.slice(0, cap.keep) };
			truncated.push({ path: cap.path, total: list.length, returned: cap.keep, tool: cap.tool });
		}
	}
	return out as ODPApplicationRecord;
}

/**
 * The file wrapper for the requested view. `full` is the wrapper as ODP gives
 * it. `summary` keeps every field and cuts the long lists to their first rows
 * (ODP lists the newest event first); `truncated` names each list that was
 * cut, its true total and the tool that returns all of it. `truncated` is
 * empty when the summary is the whole record.
 */
export function fileWrapperAnswer(wrapper: ODPSearchResponse, view: FileWrapperView) {
	if (view === 'full') return { view, ...wrapper };
	const truncated: TruncatedSection[] = [];
	const records = wrapper.patentFileWrapperDataBag.map((record) => summarizeRecord(record, truncated));
	return { view, ...wrapper, patentFileWrapperDataBag: records, truncated };
}
