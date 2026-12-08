import { type ProviderReadResult } from "../cached-provider-read.js";
import type { ConnectorContext } from "../context.js";
import type { AbstractResponse, BiblioData, CitationsResponse, ClaimsResponse, CompactFigurePage, DescriptionData, EquivalentsFamilyData, EquivalentsResponse, ErrorResponse, FamilyBiblioResponse, FamilyLegalResponse, FamilyResponse, FulltextInquiryResponse, FulltextSectionsData, ImageInquiryData, LegalResponse, NumberConvertResponse, ProceduralStepsResponse, RegisterBiblioResponse, RegisterSearchResponse, RegisterEventsResponse, SearchResponse, UnitaryPatentResponse } from "./types.js";
/**
 * EPO document module (PRD #94; tracer bullet #95, fan-out #98).
 *
 * The single seam for EPO OPS document data. Per-document operations —
 * biblio, abstract, claims, description, fulltext availability, family,
 * equivalents, legal status, forward citations, number conversion, EP
 * Register data, images/figures, and search — each own, inside the
 * implementation:
 *  - authenticated fetch via opsFetch (OAuth2 token + ~10 req/sec throttle),
 *  - hybrid memory+Redis caching composed on cachedProviderRead — one place
 *    constructs EPO cache keys (epoCacheKey), per-datum TTLs live in
 *    EPO_CACHE_TTL_SECONDS, failures are never cached,
 *  - typed-error mapping to the unified envelope (DataKeysRequiredError,
 *    ProviderKeyInvalidError, RateLimitError pass through; EPO HTTP failures
 *    become UpstreamError with the upstream status),
 *  - XML parsing via the shared extractors (xml-to-json.ts + extract.ts).
 *
 * Operations run their upstream fetch in the caller's AsyncLocalStorage
 * request context, so per-request patent keys flow through — the module never
 * captures credentials.
 *
 * The `get*Data` / `searchPatentsData` functions are the legacy direct-call
 * surface (tools registry) — thin wrappers over module operations that
 * collapse failures to the historical `{ error, status }` shape.
 */
/**
 * TTL for cached bibliographic data (24 hours — preserved from the ops biblio
 * route and the enrichment fan-out, which both used 86400s; published biblio
 * is effectively immutable).
 */
export declare const BIBLIO_CACHE_TTL_SECONDS = 86400;
/**
 * Per-datum cache TTLs, preserved from the TTL each retired route/wrapper
 * used. Published-document data (biblio, abstract, fulltext, family,
 * register biblio/UPP) is effectively immutable → 24h; status-like data
 * (legal, citations, register events/procedural) can change → 12h; searches →
 * 6h; number conversions and figure binaries never change → 7 days.
 * Claims/description are the heavier fulltext fetches (ADR 0002 cost model)
 * and keep their own keys/TTLs, distinct from biblio.
 */
export declare const EPO_CACHE_TTL_SECONDS: {
    readonly biblio: 86400;
    readonly abstract: 86400;
    readonly claims: 86400;
    readonly description: 86400;
    readonly fulltextInquiry: 86400;
    readonly fulltextSections: 86400;
    readonly family: 86400;
    readonly familyEquivalents: 86400;
    readonly equivalents: 86400;
    readonly legal: 43200;
    readonly citations: 43200;
    readonly search: 21600;
    readonly numberConvert: 604800;
    readonly images: 86400;
    readonly figure: 604800;
    readonly familyBiblio: 86400;
    readonly familyLegal: 43200;
    readonly registerBiblio: 86400;
    readonly registerSearch: 21600;
    readonly registerEvents: 43200;
    readonly registerProcedural: 43200;
    readonly registerUpp: 86400;
};
export interface GetBiblioOptions {
    /** Cache TTL override in seconds. Defaults to BIBLIO_CACHE_TTL_SECONDS. */
    ttlSeconds?: number;
}
/**
 * Bibliographic data for a published document — the module operation.
 *
 * Serves from the shared hybrid cache when possible; on a miss fetches the
 * exchange+xml biblio document (throttled, authenticated, in the caller's
 * patent-key request context), parses it with the shared extractor, and
 * caches the normalized result. Failures map to the unified envelope and are
 * never cached.
 */
export declare function getBiblio(ctx: ConnectorContext, documentId: string, opts?: GetBiblioOptions): Promise<ProviderReadResult<BiblioData>>;
/**
 * Legacy direct-call surface over getBiblio (tools registry). Same shared
 * hybrid cache entry; failures collapse to the historical `{ error, status }`
 * shape.
 */
export declare function getBiblioData(ctx: ConnectorContext, documentId: string): Promise<BiblioData | ErrorResponse>;
/** Abstract text for a published document (English preferred). */
export declare function getAbstract(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<AbstractResponse>>;
/** Legacy direct-call surface over getAbstract (tools registry). */
export declare function getAbstractData(ctx: ConnectorContext, documentId: string): Promise<{
    docId: string;
    abstract: string | null;
} | ErrorResponse>;
/**
 * Claims text for a published document. The heavier fulltext fetch (ADR 0002
 * cost model) — its cache key includes the language and stays distinct from
 * biblio's.
 */
export declare function getClaims(ctx: ConnectorContext, documentId: string, language?: string): Promise<ProviderReadResult<ClaimsResponse>>;
/** Legacy direct-call surface over getClaims (tools registry): numbered claims. */
export declare function getClaimsData(ctx: ConnectorContext, documentId: string, language?: string): Promise<any | ErrorResponse>;
/**
 * Description text for a published document, with language detection. The
 * other heavy fulltext fetch — language-qualified key, distinct from biblio's.
 */
export declare function getDescription(ctx: ConnectorContext, documentId: string, language?: string): Promise<ProviderReadResult<DescriptionData>>;
/** Legacy direct-call surface over getDescription (tools registry). */
export declare function getDescriptionData(ctx: ConnectorContext, documentId: string, language?: string): Promise<any | ErrorResponse>;
/** Fulltext availability (claims/description per language) for a document. */
export declare function getFulltextInquiry(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<FulltextInquiryResponse>>;
/**
 * Fulltext sections in the legacy direct-call shape (fulltext-documents
 * walker) — its own operation because the shape is not derivable from the
 * inquiry-based one.
 */
export declare function getFulltextSections(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<FulltextSectionsData>>;
/** Legacy direct-call surface over getFulltextSections (tools registry). */
export declare function getFulltextAvailability(ctx: ConnectorContext, documentId: string): Promise<FulltextSectionsData | ErrorResponse>;
/** INPADOC family members (publication/application/priority refs). */
export declare function getFamily(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<FamilyResponse>>;
/**
 * Family in the legacy direct-call shape (published-data equivalents
 * endpoint, exchange-documents walker) — behind getFamilyData and the EPO
 * Enrichment family field.
 */
export declare function getEquivalentsFamily(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<EquivalentsFamilyData>>;
/** Legacy direct-call surface over getEquivalentsFamily (tools registry). */
export declare function getFamilyData(ctx: ConnectorContext, documentId: string): Promise<EquivalentsFamilyData | ErrorResponse>;
/** Equivalent publications of the same document (different kind codes). */
export declare function getEquivalents(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<EquivalentsResponse>>;
/**
 * INPADOC legal events for a document (the working patent-family walker the
 * legal route always used), sorted newest first.
 */
export declare function getLegalStatus(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<LegalResponse>>;
export interface SearchPatentsOptions {
    /** Result range "start-end" (validated by the caller). Default "1-25". */
    range?: string;
    /** Fan out per-document biblio details (rides the shared biblio entries). */
    details?: boolean;
    /**
     * Comma-separated publication-country filter ('all'/absent → no filter).
     * Compiled into the CQL as `pn any "EP WO"`, so it constrains OPS's own
     * `total` rather than trimming an already-counted page.
     */
    countries?: string | null;
}
/**
 * CQL search over published data, in the ops search route's shape: total,
 * clamped range, and either bare docIds or detail items (per-doc biblio rides
 * the shared hybrid biblio entries).
 *
 * A `countries` filter is compiled INTO the CQL (`pn any "EP WO"`), so `total`
 * is OPS's count for the FILTERED query and the response is internally
 * consistent at any range. The returned `effectiveQuery` always carries the CQL
 * that was actually sent (identical to `query` when no filter applies). The
 * cache key carries every parameter that shapes the response (effective query,
 * range, details, countries).
 */
export declare function searchPatents(ctx: ConnectorContext, query: string, opts?: SearchPatentsOptions): Promise<ProviderReadResult<SearchResponse>>;
/**
 * CQL search in the legacy direct-call shape: every result as a bare item
 * (title/abstract/applicants unpopulated), unclamped range.
 */
export declare function searchPublished(ctx: ConnectorContext, query: string, range?: string): Promise<ProviderReadResult<SearchResponse>>;
/** Legacy direct-call surface over searchPublished (tools registry). */
export declare function searchPatentsData(ctx: ConnectorContext, query: string, range?: string): Promise<SearchResponse | ErrorResponse>;
/**
 * Forward citations (documents citing this one) via a CQL citation search,
 * with per-citing-document biblio details. `type` selects the citation
 * context (all/examination/opposition/applicant/other); `range` must already
 * be validated by the caller (parseCitationsRange in the route).
 */
export declare function getForwardCitations(ctx: ConnectorContext, documentId: string, type?: string, range?: string): Promise<ProviderReadResult<CitationsResponse>>;
/**
 * Convert a patent number between formats (epodoc/docdb/original). Format
 * validation stays with the callers (route + registry wrapper).
 */
export declare function convertPatentNumber(ctx: ConnectorContext, documentId: string, toFormat: string, fromFormat?: string): Promise<ProviderReadResult<NumberConvertResponse>>;
/** EP Register bibliographic data (title, applicants, prosecution status). */
export declare function getRegisterBiblio(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<RegisterBiblioResponse>>;
/**
 * The time one EP Register search has, in ms. The register search with the `biblio`
 * constituent is the heaviest OPS search this module calls: OPS builds one full register
 * record per row. A test user got a timeout on an opponent query (`op=`) three times out
 * of three with the 20 s default of a request (the cause on the side of OPS was not
 * measured live). 25 s is the longest time that still answers a typed error before the
 * 30 s default timeout of the FlowLeap CLI. A longer time is not the full fix: the tool
 * answers `upstream_timeout` with a hint to make the query narrower.
 */
export declare const REGISTER_SEARCH_DEADLINE_MS = 25000;
/**
 * EP Register search (`/register/search/biblio`, register CQL): the one OPS search
 * with a representative index (`re`), beside `op` opponent, `ia` inventor or
 * applicant, and the published-data indexes the register shares. The page
 * carries OPS's total for the query (capped at 10000: three broad queries all
 * answered exactly 10000 on 2026-10-11) and one row per application in the
 * full register biblio shape — the `biblio` constituent, which the bare
 * `/register/search` page lacks (no status, no agent address). A zero-hit search is a 404 SERVER.EntityNotFound upstream, as
 * for published-data search, and is answered as an empty page.
 */
export declare function searchRegister(ctx: ConnectorContext, query: string, range?: string): Promise<ProviderReadResult<RegisterSearchResponse>>;
/** EP Register events timeline (procedural history), newest first. */
export declare function getRegisterEvents(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<RegisterEventsResponse>>;
/** EP Register procedural steps (with phase), newest first. */
export declare function getRegisterProceduralSteps(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<ProceduralStepsResponse>>;
/** Unitary Patent Protection status for an EP patent. */
export declare function getRegisterUpp(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<UnitaryPatentResponse>>;
/** Family members with bibliographic details in one call. */
export declare function getFamilyBiblio(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<FamilyBiblioResponse>>;
/** Legal status events for every family member, newest first. */
export declare function getFamilyLegal(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<FamilyLegalResponse>>;
/** Available images/figures metadata for a patent. */
export declare function getImages(ctx: ConnectorContext, documentId: string): Promise<ProviderReadResult<ImageInquiryData>>;
/** Legacy direct-call surface over getImages (tools registry). */
export declare function getImagesData(ctx: ConnectorContext, documentId: string): Promise<ImageInquiryData | ErrorResponse>;
export interface GetFigurePageOptions {
    /** Source format fetched from EPO. Default 'pdf'. */
    sourceFormat?: "png" | "tiff" | "pdf";
    /** Rasterize the (PDF) source to PNG before caching/returning. */
    renderToPng?: boolean;
}
/**
 * One figure page as base64, from the @link path of the image inquiry
 * response. The cached value is the output binary (post-rasterization when
 * renderToPng is set), so repeat requests skip both the fetch and the
 * rasterizer; the key carries link+page+source+render.
 */
export declare function getFigurePage(ctx: ConnectorContext, link: string, page: number, opts?: GetFigurePageOptions): Promise<ProviderReadResult<string>>;
/**
 * One figure page rendered with fit=compact (#589): the PDF source scaled to
 * at most 1000 px on the long edge, grayscale, the smaller of PNG and JPEG.
 * Its own cache entry under the `compact` render qualifier, so a compact page
 * never collides with the full render of the same page and the existing
 * `png`/`raw` entries stay valid.
 */
export declare function getFigurePageCompact(ctx: ConnectorContext, link: string, page: number): Promise<ProviderReadResult<CompactFigurePage>>;
//# sourceMappingURL=direct.d.ts.map