import { KEY_REJECTED_REASON } from './reasons.js';
export { KEY_REJECTED_REASON } from './reasons.js';
import { type ProviderReadResult } from '../cached-provider-read.js';
import type { ConnectorContext } from '../context.js';
/**
 * Bump when the cached payload's shape changes, so entries written by the old
 * code are not served for the rest of their 24h TTL after a deploy (the OPS and
 * graph caches learned this the hard way: #419, #433). The key carried no
 * version before #568. 2: `sources[]`, `doi`, `arxivId`, `alsoIn`; partial
 * results no longer cached. 3: the arXiv fallback keeps quoted phrases required
 * (#570); entries cached under 2 between the #568 and #570 deploys could hold
 * OR-everything fallback answers.
 */
export declare const ACADEMIC_RESPONSE_SHAPE_VERSION = 3;
export type AcademicSourceName = 'scholar' | 'arxiv';
export interface AcademicPaper {
    title: string;
    authors: string[];
    abstract?: string;
    url: string;
    source: string;
    year?: string;
    citations?: number;
    doi?: string;
    arxivId?: string;
    /** Other sources that returned the same paper (merged into this entry). */
    alsoIn?: string[];
}
export interface AcademicYearFilter {
    fromYear?: number;
    toYear?: number;
}
export interface AcademicSearchParams {
    query: string;
    /** Source set; 'scholar' is served by Semantic Scholar. Default: both. */
    sources?: string[];
    maxResults?: number;
    filter?: AcademicYearFilter;
}
/** What one source did for this search. */
export interface AcademicSourceReport {
    source: AcademicSourceName;
    status: 'ok' | 'rate_limited' | 'error';
    /** Papers this source returned, before merging and capping. */
    returned: number;
    /** The source's own count of matching papers, when it reports one. */
    totalHits?: number;
    /** Why the source failed (a short status line, never the upstream body). */
    message?: string;
    /**
     * The structured cause, for clients that must not match message text (ADR
     * 0014). `key_rejected`: Semantic Scholar refused the forwarded key (#571).
     */
    reason?: typeof KEY_REJECTED_REASON;
    /** Seconds the source asked us to wait, on a rate limit. */
    retryAfter?: number;
}
export interface AcademicSearchData {
    papers: AcademicPaper[];
    /** Papers in this response (not the sources' hit counts — see sources[].totalHits). */
    total: number;
    sources: AcademicSourceReport[];
}
interface SourceResult {
    papers: AcademicPaper[];
    totalHits?: number;
}
/**
 * Run an academic literature search across the requested sources through the
 * read-through cache. The unified-envelope failure mapping (and the
 * no-cache-on-failure rule) come from cachedProviderRead; a partial result
 * (some source failed) is returned but not cached.
 */
export declare function runAcademicSearch(ctx: ConnectorContext, params: AcademicSearchParams): Promise<ProviderReadResult<AcademicSearchData>>;
/**
 * Interleave each source's relevance-ranked list (rank 1 of every source, then
 * rank 2, …) and fold duplicates into the first-seen entry, filling the fields
 * it lacks. Interleaving keeps arXiv preprints, which carry no citation counts,
 * from always sinking below Semantic Scholar.
 */
export declare function mergeRanked(lists: AcademicPaper[][]): AcademicPaper[];
/**
 * Build an arXiv search_query, stopwords dropped. Strict (the default): quoted
 * phrases stay phrases and every term is required (AND); a bare `all:a b c`
 * would let arXiv match any one word, which is how a battery query returned a
 * superconductivity primer. `anyTerm` (the fallback): quoted phrases stay
 * required and the plain words become one OR group; with one plain word the
 * loose query equals the strict one, and the caller skips the retry. Curly and
 * angled double quotes count as quotes. Returns undefined when nothing
 * searchable remains.
 */
export declare function buildArxivQuery(query: string, anyTerm?: boolean): string | undefined;
/**
 * Parse arXiv's Atom response. An arXiv query error comes back as HTTP 200
 * with a single entry whose id is an api/errors URL; that is a failure.
 */
export declare function parseArxivXML(xml: string): SourceResult;
//# sourceMappingURL=index.d.ts.map