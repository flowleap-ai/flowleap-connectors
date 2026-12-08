import { type PatentProvider } from './errors.js';
import type { ConnectorHost } from './host.js';
export { UpstreamError } from './errors.js';
/** The unified error envelope — the same wire shape the /v1/tools facade emits. */
export interface UnifiedErrorBody {
    success: false;
    error: {
        code: string;
        message: string;
        [detail: string]: unknown;
    };
    status: number;
}
export interface ProviderReadFailure {
    ok: false;
    /** HTTP status to respond with (mirrors body.status). */
    status: number;
    /** Extra response headers (e.g. Retry-After on 429). */
    headers: Record<string, string>;
    body: UnifiedErrorBody;
    /**
     * The error the thunk threw, when the failure came from one (ADR 0019 C2a).
     * In memory only — the wire carries `body`. A tool that re-raises a typed
     * key or rate-limit condition throws THIS object, so it keeps every field
     * the host set on it (a rejected stored key's `stored` flag, #518) without
     * reading the host's request context.
     */
    cause?: unknown;
}
export type ProviderReadResult<T> = {
    ok: true;
    data: T;
    cached: boolean;
} | ProviderReadFailure;
export interface CachedProviderReadOptions<T> {
    /** Cache key (build with getCacheKey). Must exclude post-cache mutations like `enrich`. */
    cacheKey: string;
    /** TTL in seconds for both cache layers. */
    ttlSeconds: number;
    /**
     * The provider call. Runs only on a cache miss, in the caller's request
     * context (AsyncLocalStorage patent keys flow through). Throw a typed error
     * (DataKeysRequiredError, ProviderKeyInvalidError, RateLimitError,
     * UpstreamError) for a specific envelope; any other throw maps to the
     * generic upstream failure. Failures are never cached.
     */
    fetchFresh: () => Promise<T>;
    /**
     * Optional: return false to hand a successful result back without storing
     * it — for a partial result (one source of several failed) that must not be
     * served from cache for the whole TTL. Default: every success is stored.
     */
    shouldCache?: (data: T) => boolean;
}
/**
 * Read-through cache for a provider call: serve from the hybrid memory+Redis
 * cache when possible, otherwise run `fetchFresh`, store the result in both
 * layers, and return it. The returned `data` is always safe to mutate — the
 * cached copy stays pristine.
 */
export declare function cachedProviderRead<T>(host: ConnectorHost, options: CachedProviderReadOptions<T>): Promise<ProviderReadResult<T>>;
/**
 * Map any error thrown around a provider call to the unified envelope. Used
 * internally by cachedProviderRead; exported so route adapters can keep their
 * catch-all on the same single construction site (e.g. errors thrown by
 * post-cache enrichment fan-out).
 */
export declare function mapProviderError(host: Pick<ConnectorHost, 'errorDetails'>, error: unknown): {
    status: number;
    headers: Record<string, string>;
    body: UnifiedErrorBody;
};
/**
 * Re-raise a failed provider read as the typed error it came from, for the
 * tool contract: a typed key or rate-limit condition reaches the route layer
 * as its error class (DataKeysRequiredError, ProviderKeyInvalidError,
 * RateLimitError), which the host maps canonically (the backend: 400
 * data_keys_required / 400 patent_provider_key_invalid / 429 with
 * Retry-After); everything else as a plain Error carrying the upstream message.
 *
 * The thunk's own error (`failure.cause`) is thrown when it is one of those
 * classes, so nothing the host set on it is lost. A failure built without a
 * cause (a hand-made envelope) is reconstructed from its body; `stored` then
 * says whether the rejected key of that office was a stored one (the backend
 * answers it from its request context; default: not stored).
 */
export declare function throwProviderReadError(failure: ProviderReadFailure, stored?: (provider: PatentProvider) => boolean): never;
//# sourceMappingURL=cached-provider-read.d.ts.map