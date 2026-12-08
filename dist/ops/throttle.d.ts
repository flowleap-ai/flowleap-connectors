import type { ConnectorContext, OpsBucketType } from "../context.js";
import { type EpoCredentialLookup } from "./auth.js";
import { type SleepBudget } from "./deadline.js";
export type BucketType = OpsBucketType;
/** The colour OPS gives a service: how close that service is to refusing requests. */
export type ThrottleColor = "green" | "yellow" | "red" | "black";
/** The system-wide state OPS reports; `black` means stop calling entirely. */
export type ThrottleSystemState = "idle" | "busy" | "overloaded" | "black";
/** One service's announced allowance. */
export type ThrottleServiceLimit = {
    color: ThrottleColor;
    /** Requests per minute OPS allows for this service right now. */
    perMinute: number;
};
/** A parsed `X-Throttling-Control` header. */
export type ThrottlingControl = {
    state: ThrottleSystemState;
    /** Only services this module buckets; OPS's `other` and unknown names are dropped. */
    services: Partial<Record<BucketType, ThrottleServiceLimit>>;
};
/**
 * Which credential's throttle state this request spends.
 *
 * Uses the same credential fingerprint the OPS token cache keys on (`auth.ts`), so a scope
 * and its access token are the same identity. Keyless requests — trialing users on the
 * house keys, internal callers — share the house scope on purpose.
 */
export declare function throttleScopeFor(lookup: EpoCredentialLookup | undefined): string;
export declare function getBucketForPath(path: string): BucketType;
/**
 * Parse EPO OPS's `X-Throttling-Control` header.
 *
 * Shape: `<state> (<service>=<colour>:<perMinute>, …)`, e.g.
 * `overloaded (images=green:50, inpadoc=green:30, other=green:1000, retrieval=green:50,
 * search=green:5)`. Unknown service names (OPS's `other`, anything new) and malformed
 * entries are dropped rather than failing the parse — a header we half-understand is still
 * worth obeying.
 *
 * @returns The parsed header, or `undefined` when it is absent or its state is not one OPS
 * documents (in which case the announced numbers cannot be trusted either).
 */
export declare function parseThrottlingControl(header: string | null | undefined): ThrottlingControl | undefined;
/** One bucket's throttle state, as reported by getThrottleSnapshot(). */
export type ThrottleBucketSnapshot = {
    /** Seconds of backoff still to run; 0 when the bucket is not in backoff. */
    backoffRemainingSeconds: number;
    /** Requests per minute this bucket currently allows. */
    perMinute: number;
};
/**
 * Read-only view of the HOUSE scope's buckets — the shared EPO quota, which is what
 * /v1/health's `ops_backoff_active` block reports (PRD 0001 S1). BYOK scopes are a
 * per-user concern and deliberately absent. No caller may mutate throttle state through it.
 */
export declare function getThrottleSnapshot(ctx: ConnectorContext): Record<string, ThrottleBucketSnapshot>;
/** How many credential scopes currently hold throttle state (the house scope included). */
export declare function getThrottleScopeCount(ctx: ConnectorContext): number;
/** What a throttle wait cost the caller. */
export type ThrottleResult = {
    /** Milliseconds actually slept before the request was allowed through. */
    waitedMs: number;
};
/**
 * Wait for this bucket's next token, and for any armed backoff, before an OPS call.
 *
 * Fail-fast by construction (PRD 0001 S2/S3): a wait that would cross the caller's request
 * deadline, or exceed the single-sleep cap, throws `OpsDeadlineExceededError` rather than
 * parking the request until nginx answers 504. EPO-imposed waits are never shortened, so
 * the choice is wait in full or refuse now with the seconds until the wait ends. Short
 * waits still sleep, which is what keeps a 5/min bucket usable rather than merely honest.
 *
 * With no `budget` the wait is bounded by {@link DEFAULT_WAIT_BUDGET_MS} — no caller sleeps
 * open-endedly on EPO backpressure any more.
 */
export declare function applyThrottling(ctx: ConnectorContext, path: string, budget?: SleepBudget, lookup?: EpoCredentialLookup): Promise<ThrottleResult>;
/**
 * Record what an OPS response told us about our allowance: the `Retry-After` it may carry,
 * and the `X-Throttling-Control` header it carries on every response.
 *
 * Applies to the CURRENT request's credential scope — a house-key 503 must not back off a
 * BYOK user, and vice versa.
 */
export declare function handleThrottleResponse(ctx: ConnectorContext, path: string, headers: Headers, lookup?: EpoCredentialLookup): Promise<void>;
//# sourceMappingURL=throttle.d.ts.map