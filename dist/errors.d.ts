import { ErrorCodes } from './contract/error-codes.js';
/** The patent office a typed key error names. */
export type PatentProvider = 'epo' | 'uspto';
/**
 * Every provider a host holds a USER-owned key for, so a rejected key names
 * it: the two patent offices, and Mistral for OCR (ADR 0019 C3a — the firm's
 * own key in the harness). The backend's Patent-Data Key machinery (stored
 * keys, key sources, the keys page) is per patent office and never sees
 * `mistral`.
 */
export type KeyedProvider = PatentProvider | 'mistral';
/**
 * Custom error for rate limit (429) responses
 */
export declare class RateLimitError extends Error {
    readonly statusCode = 429;
    readonly retryAfter?: number;
    readonly service: string;
    constructor(service: string, retryAfter?: number, message?: string);
}
/**
 * Custom error for API errors with status code
 */
export declare class APIError extends Error {
    readonly statusCode: number;
    readonly service: string;
    constructor(service: string, statusCode: number, message: string);
}
/**
 * A transient upstream failure the client should retry: an upstream 5xx or a
 * per-request timeout. Distinct from {@link APIError} so the error mapper can
 * turn it into a structured `503 upstream_unavailable` + `Retry-After` (a clear
 * transient-vs-permanent steer) instead of a generic 502, and so the message is
 * a short HTML-free status line rather than the upstream response body.
 */
export declare class UpstreamUnavailableError extends Error {
    /** Client-facing status is always 503 (transient). */
    readonly statusCode = 503;
    readonly service: string;
    /** Seconds to wait before retrying (honors an upstream Retry-After when known). */
    readonly retryAfter?: number;
    /** The real upstream status (e.g. 502/503/504) for logs — never leaked verbatim. */
    readonly upstreamStatus?: number;
    constructor(service: string, options?: {
        retryAfter?: number;
        upstreamStatus?: number;
        message?: string;
    });
}
/**
 * A provider call failed with a specific, provider-reported status/code/message
 * (e.g. an ODP `{ ok: false, error }` result). Thunks throw this to have the
 * failure pass through into the unified envelope verbatim instead of the
 * generic upstream-failure mapping.
 */
export declare class UpstreamError extends Error {
    readonly status: number;
    readonly code: string;
    readonly details?: Record<string, unknown> | undefined;
    constructor(status: number, code: string, message: string, details?: Record<string, unknown> | undefined);
}
/**
 * A provider rejected the USER-supplied credential (bad EPO consumer key/secret,
 * bad USPTO API key, bad Mistral key). Deliberately distinct from sign-in failures (401 →
 * re-sign-in) and the subscription gate (402): the recovery action is "update your
 * patent-data keys". The canonical HTTP mapping —
 * `400 { error: { code: 'patent_provider_key_invalid', provider } }` — lives with the
 * other error→response mappings in the backend (lib/fetch-with-retry.ts `createErrorResponse`).
 * `stored` is true when the rejected key is the user's stored key (#518): the envelope
 * then also sends the human to the keys page to replace it (the host's `errorDetails`).
 */
export declare class ProviderKeyInvalidError extends Error {
    readonly provider: KeyedProvider;
    readonly stored: boolean;
    readonly code: "patent_provider_key_invalid";
    constructor(provider: KeyedProvider, message: string, stored?: boolean);
}
/**
 * The host holds a key for this provider but refuses it to this caller (the
 * backend: a PAID subscription reached a provider chokepoint with no user key, and
 * server-key fallback is not permitted, ADR 0008). Distinct from the subscription
 * gate (402 → pay) and from a rejected user key (`patent_provider_key_invalid`
 * → the key is bad): here the recovery action is "add your patent-data keys".
 * Per-provider by construction — thrown at the specific provider's chokepoint, so
 * an EPO-only read never demands a USPTO key. The canonical HTTP mapping —
 * `400 { error: { code: 'data_keys_required', provider, keysPageUrl, nextStep } }` —
 * lives in the backend; the two #516 fields come from the host's `errorDetails`.
 */
export declare class DataKeysRequiredError extends Error {
    readonly provider: PatentProvider;
    readonly code: "data_keys_required";
    constructor(provider: PatentProvider);
}
/** Which allowance of the live data budget is spent (ADR 0026). */
export type LiveDataAllowance = 'calls' | 'drawing_pages';
/**
 * A user's daily live data budget on the House keys is used up (ADR 0026; the
 * trial data budget of ADR 0017 before). The backend's `upstream_call` hook
 * throws it; the clients never retry it and the error mappers answer
 * `429 <code>` + Retry-After. A License holder gets `live_data_budget_exhausted`;
 * a trialing user keeps the older wire code through
 * {@link TrialDataBudgetExhaustedError}. One `instanceof` of this class catches
 * both. The host composes the message (it names the keys page); the default is
 * a plain one.
 */
export declare class LiveDataBudgetExhaustedError extends Error {
    readonly provider: PatentProvider;
    readonly resetsAt: Date;
    readonly retryAfterSeconds: number;
    readonly code: typeof ErrorCodes.live_data_budget_exhausted | typeof ErrorCodes.trial_data_budget_exhausted;
    /** Which allowance is spent: live calls (default) or drawing pages. */
    readonly allowance: LiveDataAllowance;
    constructor(provider: PatentProvider, resetsAt: Date, retryAfterSeconds: number, message?: string, allowance?: LiveDataAllowance);
}
/**
 * The live data budget of a TRIALING user is used up: the same error, with the
 * wire code existing clients know, `trial_data_budget_exhausted` (ADR 0017,
 * kept by ADR 0026).
 */
export declare class TrialDataBudgetExhaustedError extends LiveDataBudgetExhaustedError {
    readonly code: "trial_data_budget_exhausted";
    constructor(provider: PatentProvider, resetsAt: Date, retryAfterSeconds: number, message?: string, allowance?: LiveDataAllowance);
}
/**
 * The host has no publication index (ADR 0026): no capability, or the backend's
 * database URL is not set. Tools answer `503 publication_index_not_configured`.
 */
export declare class PublicationIndexNotConfiguredError extends Error {
    readonly code: "publication_index_not_configured";
    constructor(message?: string);
}
/**
 * The caller is gone (the HTTP client hung up before the response was sent, the
 * user cancelled), so the work in flight was abandoned on purpose.
 *
 * Deliberately NOT an ADR 0014 wire code: it must never reach the wire, because there is
 * no socket left to answer on. Every layer that catches it either re-throws it (it is
 * never retried, and never mapped to a provider failure) or swallows it at the route,
 * where the completion line has already reported `outcome=client_gone`.
 */
export declare class ClientGoneError extends Error {
    constructor(message?: string);
}
//# sourceMappingURL=errors.d.ts.map