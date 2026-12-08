import type { ConnectorContext } from "../context.js";
type FetchOptions = {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    acceptType?: string;
    range?: string;
    maxRetries?: number;
    binary?: boolean;
    /**
     * Per-attempt timeout in ms. Defaults to OPS_FETCH_TIMEOUT_MS and is clamped
     * to whatever is left of the request deadline, whichever is shorter.
     */
    timeoutMs?: number;
    /**
     * The wall-clock budget of this logical request in ms, retries included, for an
     * operation that OPS answers slowly (the EP Register search). It can only make the
     * budget longer: the host's deadline applies when it is the larger one.
     */
    deadlineMs?: number;
};
export declare function opsFetch(ctx: ConnectorContext, path: string, options?: FetchOptions): Promise<string>;
/**
 * Fetch binary data from OPS API (for images)
 * Returns Buffer instead of string
 */
export declare function opsFetchBinary(ctx: ConnectorContext, path: string, options?: Omit<FetchOptions, 'binary'>): Promise<Buffer>;
export {};
//# sourceMappingURL=fetch.d.ts.map