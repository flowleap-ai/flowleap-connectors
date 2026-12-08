import { z } from 'zod';
import { type ProviderReadResult } from '../cached-provider-read.js';
import type { ToolAccess, ToolAnnotations, ToolContext, ToolDefinition } from './definition.js';
/** Error a tool handler raises deliberately; the route maps status/code 1:1. */
export declare class ToolError extends Error {
    status: number;
    code: string;
    details?: unknown | undefined;
    constructor(status: number, code: string, message: string, details?: unknown | undefined);
}
export type { ToolAccess, ToolAnnotations, ToolContext, ToolDefinition };
/** Default human title from a snake_case tool name: `get_us_grant` → "Get US grant". */
export declare function titleFromToolName(name: string): string;
/**
 * Identity helper that keeps per-tool handler input types inferred from the
 * schema, and applies the definition defaults: a title derived from the name,
 * read-only hints. `access` names the credential the tool spends — stated on
 * every office tool, so a host can key-gate the call before the handler runs.
 */
export declare function tool<S extends z.ZodType, C = ToolContext>(def: {
    name: string;
    description: string;
    input: S;
    handler: (input: z.infer<S>, ctx: C) => Promise<unknown>;
    access: ToolAccess;
    annotations?: {
        title: string;
    };
}): ToolDefinition<unknown, unknown, C>;
/**
 * Identifier fields accept numeric JSON (e.g. a bare patent number from a
 * CLI's key=value parsing) by converting numbers to strings BEFORE string
 * validation. Deliberately not z.coerce.string(): that would also coerce
 * undefined -> "undefined" and silently satisfy required fields.
 */
export declare function flexibleId(min: number): z.ZodPreprocess<z.ZodString, unknown>;
export declare function unwrapRead<T>(result: ProviderReadResult<T>): T;
export type OdpResult<T> = {
    ok: true;
    data: T;
} | {
    ok: false;
    error: {
        status: number;
        code: string;
        message: string;
    };
};
/** Unwrap an uncached ODP client result; the provider-reported code passes through verbatim. */
export declare function unwrapOdp<T>(result: OdpResult<T>): T;
/**
 * ODP read-through TTLs (#334). ODP is the scarcest house key (60 req/min), so
 * repeats must never touch it — but prosecution data mutates (a file wrapper
 * grows), so lookups stay modest, mirroring the EPO table's ratios:
 * search 6h (the backend's CACHE_TTL.SEARCH, pinned equal by a backend test);
 * file-wrapper lookups 24h; IFW document text 7 days (a filed document is
 * immutable — only the listing changes).
 */
export declare const ODP_SEARCH_TTL = 21600;
export declare const ODP_LOOKUP_TTL: number;
export declare const ODP_DOCUMENT_TEXT_TTL: number;
/**
 * Unwrap a CACHED ODP read for the tool contract — the ODP flavor of
 * unwrapRead:
 *  - typed key/rate-limit conditions re-raise as their error classes, which the
 *    route layer maps canonically (respondIfKnownError);
 *  - upstream 404/429 map to the facade codes NOT_FOUND / RATE_LIMITED;
 *  - anything else passes the provider-reported code through verbatim (the
 *    same behavior as unwrapOdp for uncached ODP calls).
 */
export declare function unwrapCachedOdp<T>(result: ProviderReadResult<T>): T;
/**
 * Read-through cache around an OdpResult-returning ODP client call: serve
 * repeats from the shared hybrid cache so they never touch the ODP key (and,
 * for a trialing house-key request, never charge the trial data budget —
 * ADR 0017). `{ ok: false }` results throw inside the thunk, so failures are
 * never cached and the provider-reported code passes through verbatim.
 */
export declare function cachedOdpRead<T>(ctx: ToolContext, endpoint: string, params: object, ttlSeconds: number, fetchFresh: () => Promise<OdpResult<T>>): Promise<T>;
//# sourceMappingURL=shared.d.ts.map