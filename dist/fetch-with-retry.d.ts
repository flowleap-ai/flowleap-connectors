/**
 * Fetch with Retry - Shared utility for HTTP requests with rate limit handling
 *
 * Features:
 * - Automatic retry with exponential backoff for rate limits (429)
 * - Respects Retry-After header
 * - Configurable max retries and timeout
 * - Custom error classes for different error types
 *
 * Host-scoped (ADR 0019 C1): the network is `host.fetch`, the caller-gone signal
 * `host.signal()`, the log `host.logger`. The Express-facing error responses that
 * used to share this file stay in the backend (src/lib/fetch-with-retry.ts).
 */
import type { ConnectorHost } from './host.js';
export { APIError, RateLimitError, UpstreamUnavailableError } from './errors.js';
export interface FetchWithRetryOptions {
    /** Maximum number of retries for rate limits (default: 3) */
    maxRetries?: number;
    /** Base delay in ms for exponential backoff (default: 1000) */
    baseDelayMs?: number;
    /** Maximum delay cap in ms (default: 30000) */
    maxDelayMs?: number;
    /** Service name for error messages */
    service: string;
    /** Request timeout in ms (default: 60000) */
    timeoutMs?: number;
    /** Never write the upstream response body to logs (for sensitive prompts/documents) */
    redactErrorBody?: boolean;
}
/**
 * Parse retry-after header from response (seconds or HTTP date).
 */
export declare function parseRetryAfter(headers: Headers, now?: number): number | undefined;
/**
 * Fetch with automatic retry for rate limits
 *
 * @example
 * ```ts
 * const response = await fetchWithRetry('https://api.example.com/data', {
 *   method: 'POST',
 *   headers: { 'Content-Type': 'application/json' },
 *   body: JSON.stringify({ query: 'test' }),
 * }, { service: 'ExampleAPI' });
 * ```
 */
export declare function fetchWithRetry(host: ConnectorHost, url: string, init: RequestInit, options: FetchWithRetryOptions): Promise<Response>;
//# sourceMappingURL=fetch-with-retry.d.ts.map