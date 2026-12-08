import { type ProviderReadResult } from '../cached-provider-read.js';
import type { ConnectorContext } from '../context.js';
export declare const OPENALEX_BASE = "https://api.openalex.org";
/** The polite-pool contact OpenAlex asks for (better rate limits). */
export declare const OPENALEX_MAILTO = "api@flowleap.co";
/**
 * The publication types search_npl accepts. journal-article and
 * proceedings-article are the tool's original (Crossref-style) names and map
 * to the OpenAlex types article and conference-paper (#569); the rest are
 * OpenAlex work types as spelled.
 */
export declare const NPL_PUBLICATION_TYPES: readonly ["journal-article", "book-chapter", "proceedings-article", "preprint", "review", "book", "dissertation", "report", "standard", "dataset"];
export type NplPublicationType = (typeof NPL_PUBLICATION_TYPES)[number];
/**
 * The OpenAlex filter clause for a publication type. `journal-article` and
 * `proceedings-article` are the tool's original Crossref-style names; OpenAlex
 * calls them `article` and `conference-paper`. Passing the Crossref names to
 * `type:` matched nothing, and `type_crossref:` (#565) matched nothing in
 * production either. Every other name is an OpenAlex `type` value as is.
 */
export declare function openAlexTypeFilter(type: NplPublicationType): string;
export interface NplSearchFilter {
    fromYear?: number;
    toYear?: number;
    openAccess?: boolean;
    type?: NplPublicationType;
}
export interface NplSearchParams {
    query: string;
    limit?: number;
    page?: number;
    filter?: NplSearchFilter;
}
export interface ScholarlyWork {
    id: string;
    doi: string | null;
    title: string;
    abstract: string | null;
    publicationDate: string | null;
    type: string;
    citedByCount: number;
    isOpenAccess: boolean;
    openAccessUrl: string | null;
    authors: string[];
    source: string | null;
    concepts: Array<{
        name: string;
        score: number;
    }>;
}
/** The cacheable success payload; route cache hits gain a `cached: true` flag. */
export interface NplSearchResponse {
    success: true;
    total: number;
    page: number;
    perPage: number;
    results: ScholarlyWork[];
    query: string;
}
/** The OpenAlex `select` list behind a ScholarlyWork (shared with lib/npl-resolve). */
export declare const OPENALEX_WORK_FIELDS = "id,doi,title,abstract_inverted_index,publication_date,type,cited_by_count,open_access,authorships,primary_location,concepts";
/**
 * Parse OpenAlex work into our format
 */
export declare function parseWork(work: any): ScholarlyWork;
/**
 * Run an OpenAlex scholarly-works search through the read-through cache. The
 * unified-envelope failure mapping (and the no-cache-on-failure rule) come
 * from cachedProviderRead.
 */
export declare function runNplSearch(ctx: ConnectorContext, params: NplSearchParams): Promise<ProviderReadResult<NplSearchResponse>>;
//# sourceMappingURL=index.d.ts.map