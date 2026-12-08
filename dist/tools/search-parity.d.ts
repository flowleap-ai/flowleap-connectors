import { z } from 'zod';
import type { ToolContext } from './definition.js';
export declare const searchPatentsInput: z.ZodObject<{
    query: z.ZodString;
    provider: z.ZodDefault<z.ZodEnum<{
        uspto: "uspto";
        epo_ops: "epo_ops";
    }>>;
    range: z.ZodDefault<z.ZodString>;
    details: z.ZodPreprocess<z.ZodDefault<z.ZodBoolean>, unknown>;
    countries: z.ZodOptional<z.ZodArray<z.ZodString>>;
    limit: z.ZodPreprocess<z.ZodDefault<z.ZodNumber>, unknown>;
    offset: z.ZodPreprocess<z.ZodDefault<z.ZodNumber>, unknown>;
    range_filters: z.ZodOptional<z.ZodString>;
    sort: z.ZodOptional<z.ZodString>;
    fields: z.ZodOptional<z.ZodArray<z.ZodString>>;
    facets: z.ZodOptional<z.ZodString>;
    enrich: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        abstract: "abstract";
        claims: "claims";
        ipc: "ipc";
        family: "family";
        legal: "legal";
    }>>>;
}, z.core.$strip>;
/**
 * The schema of a host with a publication index (ADR 0026): the base schema plus
 * provider `index` and its filters. `sort` is checked per provider by the object
 * refinement: an ODP sort string for uspto, `relevance` or `date` for index.
 */
export declare const searchPatentsIndexInput: z.ZodObject<{
    details: z.ZodPreprocess<z.ZodDefault<z.ZodBoolean>, unknown>;
    countries: z.ZodOptional<z.ZodArray<z.ZodString>>;
    limit: z.ZodPreprocess<z.ZodDefault<z.ZodNumber>, unknown>;
    offset: z.ZodPreprocess<z.ZodDefault<z.ZodNumber>, unknown>;
    range_filters: z.ZodOptional<z.ZodString>;
    fields: z.ZodOptional<z.ZodArray<z.ZodString>>;
    facets: z.ZodOptional<z.ZodString>;
    enrich: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        abstract: "abstract";
        claims: "claims";
        ipc: "ipc";
        family: "family";
        legal: "legal";
    }>>>;
    cpc: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodString>]>>;
    applicant: z.ZodOptional<z.ZodString>;
    inventor: z.ZodOptional<z.ZodString>;
    office: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodString>]>>;
    kind: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodArray<z.ZodString>]>>;
    from: z.ZodOptional<z.ZodString>;
    to: z.ZodOptional<z.ZodString>;
    query: z.ZodString;
    provider: z.ZodDefault<z.ZodEnum<{
        uspto: "uspto";
        epo_ops: "epo_ops";
        index: "index";
    }>>;
    range: z.ZodDefault<z.ZodString>;
    sort: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
/** The handler's input: either schema (the base one never carries provider `index`). */
export type SearchPatentsInput = z.infer<typeof searchPatentsIndexInput>;
export declare const SEARCH_PATENTS_DESCRIPTION: string;
/**
 * The description of a host with a publication index: where to start (the
 * index), when to use epo_ops, then the base description. An MCP client shows
 * the model this text and the input schema only, so the routing rule is here
 * and not only in the docs.
 */
export declare const SEARCH_PATENTS_INDEX_DESCRIPTION: string;
export declare function searchPatentsHandler(input: SearchPatentsInput, ctx: ToolContext): Promise<unknown>;
//# sourceMappingURL=search-parity.d.ts.map