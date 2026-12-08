import { z } from 'zod';
import type { ToolDefinition } from './definition.js';
import { ToolError } from './shared.js';
/**
 * The answer of search_register when the EP Register search did not answer in its time:
 * `504 upstream_timeout`. `retryable` is true (the search has no fault of its own, and
 * OPS can be faster on the next call), but the hint puts the narrower query first: the
 * same query has the same cost at OPS. The hint uses only `query` and `range`, which
 * are in each published schema of the tool.
 */
export declare function registerSearchTimeout(query: string, range: string, timeoutMs: number): ToolError;
/** The one publication-number input; the backend's image and citation tools extend it too. */
export declare const patentNumberInput: z.ZodObject<{
    patent_number: z.ZodPreprocess<z.ZodString, unknown>;
}, z.core.$strip>;
/** The one US application-number input. */
export declare const usApplicationNumberInput: z.ZodObject<{
    application_number: z.ZodPreprocess<z.ZodString, unknown>;
}, z.core.$strip>;
/**
 * The office tools, in the order the backend's catalog lists them. Both hosts
 * register exactly these, under exactly these names (ADR 0019 decision 5).
 */
export declare function officeTools(options?: OfficeToolOptions): readonly ToolDefinition[];
/** What the host offers beyond the office clients. */
export interface OfficeToolOptions {
    /**
     * The host serves the publication index (ADR 0026): search_patents publishes
     * provider `index` and its filters. Absent or false: the schema every host
     * published before ADR 0026, byte for byte.
     */
    publicationIndex?: boolean;
}
//# sourceMappingURL=office-tools.d.ts.map