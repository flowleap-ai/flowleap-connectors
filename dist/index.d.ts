import { type ConnectorContext } from './context.js';
import type { ConnectorHost } from './host.js';
import * as academic from './academic-search/index.js';
import * as fulltextRouter from './fulltext-router.js';
import * as nplResolve from './npl-resolve/index.js';
import * as nplSearch from './npl-search/index.js';
import * as ocr from './ocr/index.js';
import * as opsAuth from './ops/auth.js';
import * as direct from './ops/direct.js';
import * as opsFetch from './ops/fetch.js';
import * as throttle from './ops/throttle.js';
import { type DpmaClient, type DpmaConnectors } from './dpma/client.js';
import * as odpAuth from './uspto-odp/auth.js';
import * as documents from './uspto-odp/documents.js';
import * as enrichment from './uspto-odp/enrichment.js';
import * as patentSearch from './uspto-odp/patent-search.js';
import * as citations from './uspto-odp/search.js';
export type { ConnectorHost, ConnectorCache, ConnectorLogger, ConnectorEvent, ConnectorOcr, ConnectorUsFulltext, ConnectorPublicationIndex, PublicationIndexQuery, PublicationIndexItem, PublicationIndexPage, UsClaimsCoverage, UsClaimsMiss, UsFulltext, UsFulltextResult, ConnectorSettings, ConnectorProvider, ConnectorCredentialMap, CredentialLookup, EpoOpsCredentials, UsptoOdpCredentials, SemanticScholarCredentials, MistralCredentials, DpmaCredentials, PatentOffice, } from './host.js';
export { officeOf } from './host.js';
export type { ConnectorContext, ConnectorState, OpsTokenData, OpsBucketState, OpsBucketType, OpsScopeState } from './context.js';
export { createContext } from './context.js';
export { ErrorCodes, type ErrorCode } from './contract/error-codes.js';
export { APIError, RateLimitError, UpstreamUnavailableError, UpstreamError, ProviderKeyInvalidError, DataKeysRequiredError, TrialDataBudgetExhaustedError, LiveDataBudgetExhaustedError, PublicationIndexNotConfiguredError, ClientGoneError, type LiveDataAllowance, type PatentProvider, type KeyedProvider, } from './errors.js';
export { cachedProviderRead, mapProviderError, throwProviderReadError, type UnifiedErrorBody, type ProviderReadFailure, type ProviderReadResult, type CachedProviderReadOptions, } from './cached-provider-read.js';
export { fetchWithRetry, parseRetryAfter, type FetchWithRetryOptions } from './fetch-with-retry.js';
export { getCacheKey } from './cache-key.js';
export { runWithCacheVisibility, recordCacheRead } from './cache-visibility.js';
export { isClientGone, throwIfClientGone, abortableSleep, withClientAbort } from './client-abort.js';
export * from './patent-number.js';
export { inlineMath, inlineMathMarkup, inlineMathRuns, joinMathTokens } from './math-text.js';
export * from './representative-publication.js';
export * from './dossier-links.js';
export * from './ops/types.js';
export * from './ops/utils.js';
export * from './ops/publication.js';
export * from './ops/register-hint.js';
export * from './ops/citations-range.js';
export * from './ops/csv.js';
export * from './ops/rasterize.js';
export * from './ops/xml-to-json.js';
export * from './ops/extract.js';
export * from './ops/in-force.js';
export { OpsDeadlineExceededError, OpsTimeoutError, assertImposedWaitFits, fitDiscretionaryDelay, waitSecondsFrom, type SharedOpsQuota, type SleepBudget, type WaitSource, } from './ops/deadline.js';
export { credentialFingerprint, type EpoCredentialLookup } from './ops/auth.js';
export { parseThrottlingControl, getBucketForPath, throttleScopeFor, type BucketType, type ThrottleColor, type ThrottleSystemState, type ThrottleServiceLimit, type ThrottlingControl, type ThrottleBucketSnapshot, type ThrottleResult, } from './ops/throttle.js';
export { BIBLIO_CACHE_TTL_SECONDS, EPO_CACHE_TTL_SECONDS } from './ops/direct.js';
export type { GetBiblioOptions, SearchPatentsOptions, GetFigurePageOptions } from './ops/direct.js';
export * from './uspto-odp/index.js';
export { throwIfUserKeyRejected, isUSPTOOdpConfigured as odpLookupIsConfigured, type OdpCredentialLookup } from './uspto-odp/auth.js';
export { DPMA_BASE_URL, createDpmaClient, createDpmaConnectors, type DpmaClient, type DpmaConnectors, type DpmaCredentialLookup } from './dpma/client.js';
export * from './dpma/types.js';
export { parseDpmaHitList, parseDpmaRegisterRecord } from './dpma/wire.js';
export { classifyDpmaRegisteredNumber, dpmaPublicationNumbersMatch, isDpmaRegisteredNumber, normalizeDpmaPublicationDocNumber, parseDpmaPublicationNumber, type DpmaPublicationNumber, } from './dpma/numbers.js';
export { formatDpmaPublicationWeek, isDpmaExtractPeriod, parseDpmaPublicationWeek } from './dpma/period.js';
export { DPMA_BOOLEAN_OPERATORS, DPMA_COMPARISON_OPERATORS, DPMA_PATENT_FIELDS, dpmaPatentField, isDpmaQueryOperator, parseDpmaPatentQuery, validateDpmaPatentQuery, type DpmaFieldInput, type DpmaParsedQuery, type DpmaQueryField, type DpmaQueryToken, type DpmaQueryTokenType, } from './dpma/query.js';
export { KEY_REJECTED_REASON } from './academic-search/reasons.js';
export { ACADEMIC_RESPONSE_SHAPE_VERSION, buildArxivQuery, mergeRanked, parseArxivXML } from './academic-search/index.js';
export type { AcademicSourceName, AcademicPaper, AcademicYearFilter, AcademicSearchParams, AcademicSourceReport, AcademicSearchData, } from './academic-search/index.js';
export * from './office-coverage.js';
export type { EuroPctFallback, FulltextWorkaround, RoutedClaims, RoutedDescription } from './fulltext-router.js';
export { OPENALEX_BASE, OPENALEX_MAILTO, OPENALEX_WORK_FIELDS, NPL_PUBLICATION_TYPES, openAlexTypeFilter, parseWork, } from './npl-search/index.js';
export type { NplPublicationType, NplSearchFilter, NplSearchParams, NplSearchResponse, ScholarlyWork, } from './npl-search/index.js';
export { NPL_RESOLVE_SHAPE_VERSION, NPL_ROWS_RESOLVED_PER_CALL, MATCH_THRESHOLD, SKIPPED, parseNplReference, pickTitleMatch, resolveNplReferences, summarizeResolution, titleContainment, titleSimilarity, titleTokens, } from './npl-resolve/index.js';
export type { NplCandidate, NplResolution, NplResolutionStats, NplWorkSummary, ParsedNplReference, } from './npl-resolve/index.js';
export { OcrInputError, OcrNotConfiguredError, OcrConfigurationError, OcrHostKeyRejectedError, OCR_MODEL, OCR_CACHE_TTL, OCR_RESPONSE_SHAPE_VERSION, OCR_SUPPORTED_FORMATS, MISTRAL_API_BASE, ocrInputSchema, resolveOcr, } from './ocr/index.js';
export type { OcrInput, OcrRequestInput, OcrResponse, OcrPage, OcrImage, OcrKeyVerdict } from './ocr/index.js';
export * from './tools/index.js';
/** A client function with the context bound: the signature the backend's tools call. */
type Bound<F> = F extends (ctx: ConnectorContext, ...args: infer A) => infer R ? (...args: A) => R : never;
type BoundAll<T> = {
    readonly [K in keyof T]: Bound<T[K]>;
};
declare function opsClient(ctx: ConnectorContext): BoundAll<{
    getBiblio: typeof direct.getBiblio;
    getBiblioData: typeof direct.getBiblioData;
    getAbstract: typeof direct.getAbstract;
    getAbstractData: typeof direct.getAbstractData;
    getClaims: typeof direct.getClaims;
    getClaimsData: typeof direct.getClaimsData;
    getDescription: typeof direct.getDescription;
    getDescriptionData: typeof direct.getDescriptionData;
    getFulltextInquiry: typeof direct.getFulltextInquiry;
    getFulltextSections: typeof direct.getFulltextSections;
    getFulltextAvailability: typeof direct.getFulltextAvailability;
    getFamily: typeof direct.getFamily;
    getEquivalentsFamily: typeof direct.getEquivalentsFamily;
    getFamilyData: typeof direct.getFamilyData;
    getEquivalents: typeof direct.getEquivalents;
    getLegalStatus: typeof direct.getLegalStatus;
    searchPatents: typeof direct.searchPatents;
    searchPublished: typeof direct.searchPublished;
    searchPatentsData: typeof direct.searchPatentsData;
    getForwardCitations: typeof direct.getForwardCitations;
    convertPatentNumber: typeof direct.convertPatentNumber;
    getRegisterBiblio: typeof direct.getRegisterBiblio;
    searchRegister: typeof direct.searchRegister;
    getRegisterEvents: typeof direct.getRegisterEvents;
    getRegisterProceduralSteps: typeof direct.getRegisterProceduralSteps;
    getRegisterUpp: typeof direct.getRegisterUpp;
    getFamilyBiblio: typeof direct.getFamilyBiblio;
    getFamilyLegal: typeof direct.getFamilyLegal;
    getImages: typeof direct.getImages;
    getImagesData: typeof direct.getImagesData;
    getFigurePage: typeof direct.getFigurePage;
    getFigurePageCompact: typeof direct.getFigurePageCompact;
    opsFetch: typeof opsFetch.opsFetch;
    opsFetchBinary: typeof opsFetch.opsFetchBinary;
    getAccessToken: typeof opsAuth.getAccessToken;
    resolveEpoCredentials: typeof opsAuth.resolveEpoCredentials;
    clearOpsTokenCache: typeof opsAuth.clearOpsTokenCache;
    applyThrottling: typeof throttle.applyThrottling;
    handleThrottleResponse: typeof throttle.handleThrottleResponse;
    getThrottleSnapshot: typeof throttle.getThrottleSnapshot;
    getThrottleScopeCount: typeof throttle.getThrottleScopeCount;
}>;
declare function odpClient(ctx: ConnectorContext): BoundAll<{
    searchCitationsByApplication: typeof citations.searchCitationsByApplication;
    searchCitationsByDocument: typeof citations.searchCitationsByDocument;
    getCitationStats: typeof citations.getCitationStats;
    getForwardCitations: typeof citations.getForwardCitations;
    getNoveltyDestroyingCitations: typeof citations.getNoveltyDestroyingCitations;
    searchODPApplications: typeof patentSearch.searchODPApplications;
    getODPApplicationByNumber: typeof patentSearch.getODPApplicationByNumber;
    getODPApplicationContinuity: typeof patentSearch.getODPApplicationContinuity;
    getODPApplicationTransactions: typeof patentSearch.getODPApplicationTransactions;
    getODPApplicationAssignment: typeof patentSearch.getODPApplicationAssignment;
    getODPApplicationForeignPriority: typeof patentSearch.getODPApplicationForeignPriority;
    getODPApplicationAdjustment: typeof patentSearch.getODPApplicationAdjustment;
    getODPApplicationAttorney: typeof patentSearch.getODPApplicationAttorney;
    getODPApplicationAssociatedDocuments: typeof patentSearch.getODPApplicationAssociatedDocuments;
    getODPApplicationDocuments: typeof documents.getODPApplicationDocuments;
    getODPDocumentText: typeof documents.getODPDocumentText;
    enrichRecords: typeof enrichment.enrichRecords;
    resolveOdpCredentials: typeof odpAuth.resolveOdpCredentials;
    getUSPTOOdpApiKey: typeof odpAuth.getUSPTOOdpApiKey;
    getUSPTOOdpAuthHeader: typeof odpAuth.getUSPTOOdpAuthHeader;
}>;
declare function academicClient(ctx: ConnectorContext): BoundAll<{
    runAcademicSearch: typeof academic.runAcademicSearch;
}>;
/** The text tier (ADR 0024): claims and description routed by office, the US arm through `host.usFulltext`. */
declare function fulltextClient(ctx: ConnectorContext): BoundAll<{
    getClaimsRouted: typeof fulltextRouter.getClaimsRouted;
    getDescriptionRouted: typeof fulltextRouter.getDescriptionRouted;
}>;
/** OpenAlex: the NPL search and the cited-reference resolution. No key. */
declare function openalexClient(ctx: ConnectorContext): BoundAll<{
    runNplSearch: typeof nplSearch.runNplSearch;
    resolveNplReference: typeof nplResolve.resolveNplReference;
    withResolvedNpl: typeof nplResolve.withResolvedNpl;
}>;
/**
 * Mistral OCR (ADR 0019 C3a) on the host's `mistral` credential: the OCR run
 * (24h through the host cache), the settings-card key test, and whether this
 * host can OCR at all.
 */
declare function ocrClient(ctx: ConnectorContext): BoundAll<{
    runOcr: typeof ocr.runOcr;
    verifyKey: typeof ocr.verifyKey;
    isConfigured: typeof ocr.isOcrConfigured;
}>;
export type OpsClient = ReturnType<typeof opsClient>;
export type OdpClient = ReturnType<typeof odpClient>;
export type AcademicClient = ReturnType<typeof academicClient>;
export type FulltextClient = ReturnType<typeof fulltextClient>;
export type OpenalexClient = ReturnType<typeof openalexClient>;
export type OcrClient = ReturnType<typeof ocrClient>;
export interface Connectors extends DpmaConnectors {
    readonly host: ConnectorHost;
    /** The instance context, for a caller that uses the ctx-first module functions directly. */
    readonly context: ConnectorContext;
    readonly ops: OpsClient;
    readonly odp: OdpClient;
    readonly academic: AcademicClient;
    /** The text tier router (ADR 0019 C2a). */
    readonly fulltext: FulltextClient;
    /** OpenAlex (ADR 0019 C2a). */
    readonly openalex: OpenalexClient;
    /** Mistral OCR on the host's `mistral` credential (ADR 0019 C3a). */
    readonly ocr: OcrClient;
    /** DPMAconnectPlus register data of DE patents and utility models. */
    readonly dpma: DpmaClient;
}
/**
 * Build the three clients over one host. Every instance keeps its own OPS token
 * cache, throttle buckets and ODP request spacing: two hosts in one process
 * never share state.
 */
export declare function createConnectors(host: ConnectorHost): Connectors;
//# sourceMappingURL=index.d.ts.map