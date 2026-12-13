import type { DpmaConnectors } from '../dpma/client.js';
import type { ToolCaller, ToolDefinition } from './definition.js';
export interface DpmaToolContext {
    readonly connectors: DpmaConnectors;
    readonly signal?: AbortSignal;
    readonly caller?: ToolCaller;
}
export type DpmaToolDefinition<I = unknown, O = unknown> = ToolDefinition<I, O, DpmaToolContext>;
/** The hits of one page of `search_dpma_register` when the caller names no limit. */
export declare const DPMA_SEARCH_DEFAULT_LIMIT = 25;
/** The events of one page of `get_dpma_register_record` when the caller names no limit. */
export declare const DPMA_EVENTS_DEFAULT_LIMIT = 20;
export declare const DPMA_CONNECTOR_HELP: {
    provider: "dpma";
    language: string;
    summary: string;
    fields: import("../dpma/query.js").DpmaQueryField[];
    booleanOperators: ("AND" | "OR" | "NOT" | "UND" | "ODER" | "NICHT")[];
    comparisonOperators: ("<" | ">" | "=" | ">=" | "<=")[];
    rules: string[];
    limits: string[];
    examples: string[];
};
/**
 * The DPMA tools, in catalog order. Register them only in the door that holds
 * the DPMAconnectPlus access of the firm; they are not in `officeTools()`.
 */
export declare function dpmaTools(): DpmaToolDefinition[];
//# sourceMappingURL=dpma-tools.d.ts.map