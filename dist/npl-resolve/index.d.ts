import { type ProviderReadResult } from '../cached-provider-read.js';
import type { ConnectorContext } from '../context.js';
import { type ScholarlyWork } from '../npl-search/index.js';
/** Bump with any change to what `resolveNplReference` returns (the cache key carries it). */
export declare const NPL_RESOLVE_SHAPE_VERSION = 1;
/** Title similarity at or above which a candidate is the cited work. */
export declare const MATCH_THRESHOLD = 0.9;
export interface ParsedNplReference {
    doi: string | null;
    openalexId: string | null;
    /** The quoted title, when the string quotes one. */
    title: string | null;
    year: number | null;
    /** EPO's own NPL accession number (XP…). Not resolvable through OpenAlex; kept for the reader. */
    xpNumber: string | null;
}
export interface NplCandidate {
    work: Pick<ScholarlyWork, 'id' | 'doi' | 'title' | 'publicationDate' | 'source'>;
    /** Title similarity, 0–1. */
    score: number;
}
export interface NplResolution {
    reference: string;
    parsed: ParsedNplReference;
    /**
     * `matched`: `work` is the cited record. `candidates`: OpenAlex had similar
     * works but none is certain (see `candidates`). `not_found`: nothing similar.
     */
    status: 'matched' | 'candidates' | 'not_found';
    method: 'openalex_id' | 'doi' | 'title' | null;
    /** 1 for an id or DOI hit; the title similarity for a title match. */
    confidence: number | null;
    work: ScholarlyWork | null;
    candidates: NplCandidate[];
}
export declare function parseNplReference(reference: string): ParsedNplReference;
/** Lowercase ASCII words: accents folded, punctuation dropped. */
export declare function titleTokens(text: string): string[];
/** Dice coefficient over the two titles' word sets. */
export declare function titleSimilarity(a: string, b: string): number;
/**
 * For a string with no quoted title: the share of the candidate title's words
 * that the citation string contains. A short title scores 0 — "Introduction"
 * appears in too many strings to prove anything.
 */
export declare function titleContainment(title: string, citation: string): number;
/** Pick the cited work from title-search results. Pure. */
export declare function pickTitleMatch(reference: string, parsed: ParsedNplReference, works: ScholarlyWork[]): Pick<NplResolution, 'status' | 'method' | 'confidence' | 'work' | 'candidates'>;
/** Resolve one cited reference (a citation string, a DOI or an OpenAlex id) through the read-through cache. */
export declare function resolveNplReference(ctx: ConnectorContext, rawReference: string): Promise<ProviderReadResult<NplResolution>>;
/** What a citation row carries: the record in brief, or why there is none. */
export interface NplWorkSummary {
    /** `skipped`: over the per-call cap, not looked up (get_npl_work resolves it). */
    status: NplResolution['status'] | 'lookup_failed' | 'skipped';
    method: NplResolution['method'];
    confidence: number | null;
    work: {
        openalexId: string;
        doi: string | null;
        title: string;
        abstract: string | null;
        publicationDate: string | null;
        source: string | null;
        openAccessUrl: string | null;
    } | null;
    candidates?: NplCandidate[];
    /** Only on `lookup_failed`: the error code of the failed read. */
    error?: string;
}
export declare function summarizeResolution(resolution: NplResolution): NplWorkSummary;
/** At most this many distinct references are looked up per response; the rest say `skipped`. */
export declare const NPL_ROWS_RESOLVED_PER_CALL = 40;
export interface NplResolutionStats {
    /** Distinct NPL references in the response. */
    references: number;
    matched: number;
    candidates: number;
    notFound: number;
    failed: number;
    /** Over the per-call cap: not looked up (get_npl_work resolves them one by one). */
    skipped: number;
}
/**
 * Resolve many references, a few at a time, each failure kept as
 * `lookup_failed` rather than failing the caller. `lookup` is injectable so the
 * baseline can go through the get_npl_work handler and tests need no network.
 */
export declare function resolveNplReferences(references: string[], lookup: (reference: string) => Promise<NplResolution>): Promise<{
    byReference: Map<string, NplWorkSummary>;
    stats: NplResolutionStats;
}>;
/** `resolveNplReference` for batch callers: the data, or a throw carrying the envelope's error code. */
export declare function resolveNplOrThrow(ctx: ConnectorContext, reference: string): Promise<NplResolution>;
/**
 * get_bibliography `resolve_npl`: each `citedReferences` entry with an `npl`
 * string gains `nplWork`, and the payload gains `nplResolution` (the counts).
 * Additive: nothing already in the payload changes.
 */
export declare function withResolvedNpl<T extends {
    citedReferences?: unknown;
}>(ctx: ConnectorContext, biblio: T): Promise<T & {
    nplResolution: NplResolutionStats;
}>;
/** A reference over the per-call cap: not looked up. */
export declare const SKIPPED: NplWorkSummary;
//# sourceMappingURL=index.d.ts.map