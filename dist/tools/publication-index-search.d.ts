import { z } from 'zod';
import type { PublicationIndexQuery } from '../host.js';
import type { ToolContext } from './definition.js';
/** The source of every publication-index answer (ADR 0026 decision 2: CC BY attribution). */
export declare const PUBLICATION_INDEX_SOURCE = "publication_index";
/** The attribution every answer from the publication index carries (CC BY 4.0). */
export declare const PUBLICATION_INDEX_ATTRIBUTION: Readonly<{
    source: "Google Patents Public Datasets";
    provider: "IFI CLAIMS Patent Services and Google";
    license: "CC BY 4.0";
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/";
    text: "Contains data from Google Patents Public Datasets (IFI CLAIMS Patent Services and Google), licensed under CC BY 4.0.";
}>;
/** The attribution of an index answer: the edition record's own text when the host has one, else the default. */
export declare function publicationIndexAttribution(text?: string | null): Readonly<{
    source: "Google Patents Public Datasets";
    provider: "IFI CLAIMS Patent Services and Google";
    license: "CC BY 4.0";
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/";
    text: "Contains data from Google Patents Public Datasets (IFI CLAIMS Patent Services and Google), licensed under CC BY 4.0.";
}> | {
    text: string;
    source: "Google Patents Public Datasets";
    provider: "IFI CLAIMS Patent Services and Google";
    license: "CC BY 4.0";
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/";
};
export declare const INDEX_SORTS: readonly ["relevance", "date"];
export type IndexSort = (typeof INDEX_SORTS)[number];
/**
 * The index filters, spread into the search_patents input. Each says `index only`:
 * the other providers take their filters in the query (CQL, Lucene).
 */
export declare const publicationIndexFilters: {
    cpc: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodString>]>>;
    applicant: z.ZodOptional<z.ZodString>;
    inventor: z.ZodOptional<z.ZodString>;
    office: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodString>]>>;
    kind: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodString>]>>;
    from: z.ZodOptional<z.ZodString>;
    to: z.ZodOptional<z.ZodString>;
};
/** The index part of the search_patents input, as the handler reads it. */
interface IndexSearchInput {
    query: string;
    range: string;
    sort?: string;
    cpc?: string | string[];
    applicant?: string;
    inventor?: string;
    office?: string | string[];
    kind?: string | string[];
    from?: string;
    to?: string;
}
/** Build the capability query from the tool input; refuse a page the EPO arm would refuse. */
export declare function toPublicationIndexQuery(input: IndexSearchInput): PublicationIndexQuery;
/** The handler of search_patents provider=index. */
export declare function searchPublicationIndex(input: IndexSearchInput, ctx: ToolContext): Promise<unknown>;
export {};
//# sourceMappingURL=publication-index-search.d.ts.map