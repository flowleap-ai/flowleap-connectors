/**
 * USPTO Enriched Citation Search
 *
 * Search and retrieve patent citation data from USPTO's Enriched Citation API.
 * Talks to the ODP host (api.uspto.gov) — the legacy developer.uspto.gov host
 * decommissions 2026-05-29. Request/response shape and all 22 field names are
 * identical between the legacy and ODP variants; only the base URL and the
 * X-API-KEY header differ. See ADR 0003.
 */
import type { ConnectorContext } from '../context.js';
import type { CitationSearchOptions, CitationSearchResult } from './types.js';
/**
 * Search citations by patent application number
 *
 * Find all prior art citations for a given patent application.
 *
 * @param applicationNumber - USPTO application number (e.g., "16000001" or "16/000,001")
 * @param options - Search options
 */
export declare function searchCitationsByApplication(ctx: ConnectorContext, applicationNumber: string, options?: CitationSearchOptions): Promise<CitationSearchResult>;
/**
 * Search for applications that cite a specific document
 *
 * Find all patent applications that have been rejected based on a specific prior art document.
 * Useful for understanding the impact/relevance of a patent.
 *
 * @param citedDocument - The cited document identifier (e.g., "US 20150284881 A1")
 * @param options - Search options
 */
export declare function searchCitationsByDocument(ctx: ConnectorContext, citedDocument: string, options?: CitationSearchOptions): Promise<CitationSearchResult>;
/**
 * Get citation statistics for a patent application
 *
 * Returns counts of X, Y, A citations and examiner vs applicant citations.
 *
 * Both splits partition the counted rows (cold-start walkthrough B3): live
 * ODP data has rows where NEITHER origin indicator is set, so the old
 * per-flag counting produced examiner + applicant < total. Every row now
 * lands in exactly one origin bucket (examiner > applicant precedence for
 * the both-true case ODP is not supposed to emit, `unknownOrigin`
 * otherwise) and exactly one category bucket (`other` for anything outside
 * X/Y/A), so each split sums to `total` whenever all rows were fetched
 * (`total` is upstream numFound; the fetch caps at 1000 rows).
 */
export declare function getCitationStats(ctx: ConnectorContext, applicationNumber: string): Promise<{
    success: boolean;
    stats?: {
        total: number;
        byCategory: {
            X: number;
            Y: number;
            A: number;
            other: number;
        };
        examinerCited: number;
        applicantCited: number;
        /** Rows carrying neither origin indicator (a real third state in ODP data). */
        unknownOrigin: number;
        nplCount: number;
    };
    error?: string;
}>;
/**
 * Get forward citations (patents that cite a given patent)
 *
 * Note: This searches for office actions where the given patent was used as prior art.
 */
export declare function getForwardCitations(ctx: ConnectorContext, patentNumber: string, options?: CitationSearchOptions): Promise<CitationSearchResult>;
/**
 * Get X-rated (novelty-destroying) citations only
 *
 * These are the most relevant prior art references that the examiner
 * considered to anticipate the claims.
 */
export declare function getNoveltyDestroyingCitations(ctx: ConnectorContext, applicationNumber: string, options?: CitationSearchOptions): Promise<CitationSearchResult>;
//# sourceMappingURL=search.d.ts.map