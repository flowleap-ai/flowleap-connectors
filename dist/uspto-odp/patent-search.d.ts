/**
 * USPTO ODP Patent Search
 *
 * Thin client over USPTO Open Data Portal's `/api/v1/patent/applications/*`
 * endpoints (search, lookup-by-application-number, continuity). Replaces the
 * retired PatentsView Search API. See ADR 0002 for the passthrough shape.
 */
import type { ConnectorContext } from '../context.js';
export interface ODPSearchRequest {
    q?: string;
    rangeFilters?: ODPRangeFilter[];
    sort?: ODPSortField[];
    fields?: string[];
    facets?: string[];
    pagination?: {
        limit?: number;
        offset?: number;
    };
}
/** One ODP range: both ends required, inclusive (dates YYYY-MM-DD or integers). */
export interface ODPRangeFilter {
    field: string;
    valueFrom: string;
    valueTo: string;
}
export interface ODPSortField {
    field: string;
    order: 'asc' | 'desc';
}
export interface ODPApplicationMetaData {
    inventionTitle?: string;
    patentNumber?: string;
    filingDate?: string;
    grantDate?: string;
    firstApplicantName?: string;
    firstInventorName?: string;
    applicationTypeLabelName?: string;
    applicationTypeCode?: string;
    applicationStatusCode?: number;
    applicationStatusDescriptionText?: string;
    publicationCategoryBag?: string[];
    cpcClassificationBag?: Array<Record<string, unknown>> | string[];
    [key: string]: unknown;
}
export interface ODPApplicationRecord {
    applicationNumberText: string;
    applicationMetaData?: ODPApplicationMetaData;
    [key: string]: unknown;
}
export interface ODPSearchResponse {
    count: number;
    patentFileWrapperDataBag: ODPApplicationRecord[];
    requestIdentifier?: string;
}
export interface ODPSearchError {
    status: number;
    code: string;
    message: string;
    upstreamRequestIdentifier?: string;
}
export type ODPSearchResult = {
    ok: true;
    data: ODPSearchResponse;
} | {
    ok: false;
    error: ODPSearchError;
};
export declare function searchODPApplications(ctx: ConnectorContext, request: ODPSearchRequest): Promise<ODPSearchResult>;
/**
 * Fetch the full ODP application record by applicationNumberText.
 * Returns count: 0 / empty bag if the application is not found.
 */
export declare function getODPApplicationByNumber(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
/**
 * Fetch parent/child continuity for an application — ODP's closest analog
 * to a patent family graph (decision B in ADR 0002).
 */
export declare function getODPApplicationContinuity(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
/**
 * File-wrapper sub-resources sharing the { count, patentFileWrapperDataBag }
 * envelope. Each is a projection of the full application record — the base
 * lookup already contains every bag — but the targeted paths keep payloads
 * small for agent consumption.
 */
/** Prosecution transaction/event history (eventDataBag). */
export declare function getODPApplicationTransactions(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
/** Assignment records (assignmentBag) — reel/frame, assignors, assignees. */
export declare function getODPApplicationAssignment(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
/** Foreign priority claims (foreignPriorityBag). */
export declare function getODPApplicationForeignPriority(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
/** Patent term adjustment data (patentTermAdjustmentData) — official PTA day counts. */
export declare function getODPApplicationAdjustment(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
/** Attorney/agent of record (recordAttorney) — power of attorney, customer number. */
export declare function getODPApplicationAttorney(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
/** Grant/pgpub bulk-dataset XML pointers (grantDocumentMetaData, pgpubDocumentMetaData). */
export declare function getODPApplicationAssociatedDocuments(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPSearchResult>;
export declare function parseODPError(status: number, rawBody: string): ODPSearchError;
export declare const ODP_DEFAULT_FIELDS: string[];
//# sourceMappingURL=patent-search.d.ts.map