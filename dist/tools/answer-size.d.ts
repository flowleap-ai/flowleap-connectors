import type { CitedReference, FamilyResponse, LegalEvent, LegalResponse } from '../ops/types.js';
import { type FamilyRepresentatives, type RepresentativeMember } from '../representative-publication.js';
import type { ODPDocumentsResponse } from '../uspto-odp/documents.js';
import type { ODPApplicationRecord, ODPSearchResponse } from '../uspto-odp/patent-search.js';
/** The largest page a caller can ask for, on every paged tool here. */
export declare const ANSWER_MAX_LIMIT = 1000;
export declare const FAMILY_DEFAULT_LIMIT = 100;
export type FamilyView = 'summary' | 'full';
/** Each option that is absent takes the default of the tool's schema. */
export interface FamilyAnswerOptions {
    view?: FamilyView;
    limit?: number;
    offset?: number;
    /** Two-letter office code; only the members and rows of that office. */
    country?: string;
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
export declare function familyAnswer(family: FamilyResponse, options?: FamilyAnswerOptions): {
    next?: string | undefined;
    representativesTotal: number;
    representativesReturned: number;
    offset: number;
    recordsTotal: number;
    recordsReturned: number;
    dossiers: {
        global?: import("../dossier-links.js").DossierLink | undefined;
        note: string;
        offices: Record<string, import("../dossier-links.js").DossierOffice>;
    };
    representatives?: {
        members: (RepresentativeMember & {
            dossier?: {
                office: string;
                url: string;
            };
        })[];
        rule: typeof import("../representative-publication.js").REPRESENTATIVE_PUBLICATION_RULE;
        note: string;
    } | undefined;
    members?: import("../ops/types.js").FamilyMember[] | undefined;
    countries: Record<string, number>;
    country?: string | undefined;
    view: FamilyView;
    docId: string;
    familyId?: string;
    memberCount: number;
    recordCount: number;
};
export declare const LEGAL_STATUS_DEFAULT_LIMIT = 50;
/**
 * One legal event with `eventDate`: the date of the event itself (OPS L007EP,
 * which the payload already carries as `gazette.date`). `date` is the date the
 * EPO created or last changed the RECORD (L019EP) and can be years later: an
 * agent that reads `date` as the event date reports a 2015 grant as a 2026
 * event. Where OPS gives no L007EP, `eventDate` repeats `date`.
 */
export declare function withEventDate<E extends Pick<LegalEvent, 'date' | 'gazette'>>(event: E): E & {
    eventDate: string;
};
/**
 * The legal-status payload: every event with `eventDate`, the state lists at
 * the top level and, for an EP publication, `inForceSummary`: the status per
 * state derived from the events (../ops/in-force.ts). The summary depends on
 * the date of the call, so it is computed here, after the cache read, and is
 * never in a cached payload. Shared by get_legal_status and get_patent_summary.
 */
export declare function legalStatusPayload(docId: string, data: LegalResponse, options?: {
    today?: Date;
}): {
    inForceSummary?: import("../ops/in-force.js").InForceSummary | undefined;
    docId: string;
    events: (LegalEvent & {
        eventDate: string;
    })[];
    designatedStates: string[];
    extensionStates: string[];
};
/** One page of the legal-status payload, with the totals. The state lists and the in-force summary are always whole. */
export declare function legalStatusPage(docId: string, data: LegalResponse, options?: {
    limit?: number;
    offset?: number;
    today?: Date;
}): {
    events: (LegalEvent & {
        eventDate: string;
    })[];
    eventsTotal: number;
    eventsReturned: number;
    offset: number;
    inForceSummary?: import("../ops/in-force.js").InForceSummary | undefined;
    docId: string;
    designatedStates: string[];
    extensionStates: string[];
};
/** The number of legal events in the legal-status part of get_patent_summary. */
export declare const SUMMARY_LEGAL_EVENTS = 10;
/**
 * The legal-status part of get_patent_summary: the state lists, the in-force
 * summary and the newest events only. A granted EP patent has one lapse event
 * for each designated state, and the whole list made the summary 25 to 30 KB
 * (measured on EP2784162B1). The rest of the events is get_legal_status, whose
 * `limit` and `offset` are in every published schema of that tool.
 */
export declare function summaryLegalStatus(docId: string, data: LegalResponse, options?: {
    today?: Date;
}): {
    events: (LegalEvent & {
        eventDate: string;
    })[];
    eventsTotal: number;
    eventsReturned: number;
    offset: number;
    inForceSummary?: import("../ops/in-force.js").InForceSummary | undefined;
    docId: string;
    designatedStates: string[];
    extensionStates: string[];
} | {
    hint: string;
    events: (LegalEvent & {
        eventDate: string;
    })[];
    eventsTotal: number;
    eventsReturned: number;
    offset: number;
    inForceSummary?: import("../ops/in-force.js").InForceSummary | undefined;
    docId: string;
    designatedStates: string[];
    extensionStates: string[];
};
/**
 * The number of cited references in the default get_bibliography answer. A
 * search report can cite hundreds of documents: EP2784162B1 has 588 cited
 * references, 88 KB of the 92 KB bibliography (measured 2026-11-22).
 */
export declare const CITED_REFERENCES_DEFAULT_LIMIT = 25;
/** The number of cited references in the bibliography part of get_patent_summary. */
export declare const SUMMARY_CITED_REFERENCES = 10;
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
export declare function withCitedReferencesPage<B extends {
    docId?: string;
    citedReferences?: CitedReference[];
}>(biblio: B, options?: CitedReferencesOptions): B;
/** The number of family members (applications) in the family part of get_patent_summary. */
export declare const SUMMARY_FAMILY_MEMBERS = 20;
/**
 * The number of publication rows (`familyMembers`) in the family part of
 * get_patent_summary. Fewer than the members: each member already lists its
 * publications, so the rows repeat them. The list stays because a client
 * reads it (the CLI prints the first 8 rows).
 */
export declare const SUMMARY_FAMILY_PUBLICATIONS = 10;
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
export declare function summaryFamily<F extends SummaryFamilyInput>(family: F, docId: string): F & {
    hint?: string | undefined;
    representativesTotal?: number | undefined;
    representativesReturned?: number | undefined;
    familyMembersTotal: number;
    familyMembersReturned: number;
    representatives?: {
        members: RepresentativeMember[];
        rule: typeof import("../representative-publication.js").REPRESENTATIVE_PUBLICATION_RULE;
        note: string;
    } | undefined;
    familyMembers?: unknown[] | undefined;
};
export declare const DOCUMENTS_DEFAULT_LIMIT = 100;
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
export declare function documentsAnswer(data: ODPDocumentsResponse, options: DocumentsAnswerOptions): {
    applicationNumber: string;
    total: number;
    matched: number;
    returned: number;
    offset: number;
    documentCodes: Record<string, number>;
    documents: {
        downloadOptionBag?: import("../uspto-odp/documents.js").ODPDownloadOption[] | undefined;
        documentIdentifier: string;
        documentCode: string | undefined;
        description: string | undefined;
        officialDate: string | undefined;
        direction: string | undefined;
        pageCount: number | undefined;
    }[];
};
export type FileWrapperView = 'summary' | 'full';
/**
 * The file-wrapper lists a summary cuts, with the number of rows it keeps and
 * the tool that serves the whole list. A path with a dot is a list inside an
 * object of the record.
 */
export declare const FILE_WRAPPER_SUMMARY_CAPS: ReadonlyArray<{
    path: string;
    keep: number;
    tool: string;
}>;
/** One list a summary cut: where it is, how many rows it has, how many the answer holds, and the tool for all of them. */
export interface TruncatedSection {
    path: string;
    total: number;
    returned: number;
    tool: string;
}
/**
 * The file wrapper for the requested view. `full` is the wrapper as ODP gives
 * it. `summary` keeps every field and cuts the long lists to their first rows
 * (ODP lists the newest event first); `truncated` names each list that was
 * cut, its true total and the tool that returns all of it. `truncated` is
 * empty when the summary is the whole record.
 */
export declare function fileWrapperAnswer(wrapper: ODPSearchResponse, view: FileWrapperView): {
    count: number;
    patentFileWrapperDataBag: ODPApplicationRecord[];
    requestIdentifier?: string;
    view: "full";
} | {
    patentFileWrapperDataBag: ODPApplicationRecord[];
    truncated: TruncatedSection[];
    count: number;
    requestIdentifier?: string;
    view: "summary";
};
export {};
//# sourceMappingURL=answer-size.d.ts.map