import type { ConnectorContext } from '../context.js';
/** Cache TTL for OCR results, in seconds (24 hours — OCR output never changes for the same file). */
export declare const OCR_CACHE_TTL = 86400;
/**
 * The shape version of a cached OCR result (AGENTS.md Gotchas: every cached payload
 * carries one in its key). Since C3a the result rides the host's cache — on the backend
 * the hybrid memory+Valkey tier, where an entry outlives a deploy — so a change to what
 * `runOcr` returns bumps this constant in the SAME commit, or the warm tier keeps serving
 * the old shape for the full TTL.
 */
export declare const OCR_RESPONSE_SHAPE_VERSION = 1;
/** The Mistral Document AI model this client drives (the API alias). */
export declare const OCR_MODEL = "mistral-ocr-latest";
/** Mistral's REST API: the base of the OCR call and the key test when the credential names no `baseUrl`. */
export declare const MISTRAL_API_BASE = "https://api.mistral.ai";
/** File extensions the client accepts, in the order the health probe reports. */
export declare const OCR_SUPPORTED_FORMATS: readonly ["pdf", "png", "jpg", "jpeg", "gif", "webp", "avif", "docx", "pptx"];
/**
 * OCR Response type
 */
export interface OcrImage {
    id: string;
    base64: string;
    mimeType: string;
}
export interface OcrPage {
    pageNumber: number;
    markdown: string;
    dimensions?: {
        width: number;
        height: number;
    };
    images?: OcrImage[];
}
export interface OcrResponse {
    success: boolean;
    filename?: string;
    pages: OcrPage[];
    markdown: string;
    images: OcrImage[];
    /** How many images the document yielded, even when they are not included. */
    imageCount?: number;
    pageCount: number;
    model: string;
    processingTimeMs: number;
    cached?: boolean;
}
export interface OcrRequestInput {
    /** Base64-encoded file content (no data: prefix). Requires `filename`. */
    file?: string;
    /** File name including extension — determines the document type. */
    filename?: string;
    /** Publicly reachable URL to a PDF/image/document. */
    url?: string;
    /** Include extracted images as base64 (default false — text only). */
    include_images?: boolean;
}
/** What `verifyKey` answers: the settings card shows green or red with the message. */
export interface OcrKeyVerdict {
    ok: boolean;
    message: string;
}
/** Bad OCR input the caller can fix (missing file/url, missing filename, unsupported type). */
export declare class OcrInputError extends Error {
    code: string;
    constructor(message: string, code: string);
}
/**
 * The host holds no Mistral key (`credentials('mistral')` is `missing`), so
 * OCR cannot run here. A host's own `ocr` capability throws it for the same
 * condition, so the IFW document reader maps one class to `ocr_unavailable`.
 */
export declare class OcrNotConfiguredError extends Error {
    constructor(message?: string);
}
/**
 * The host's Mistral credential names a `baseUrl` that is not allowed: OCR
 * cannot run here until the host's configuration is corrected. Not an
 * OcrNotConfiguredError, so no caller reports it as a missing key.
 */
export declare class OcrConfigurationError extends Error {
    constructor(message: string);
}
/**
 * Mistral rejected the HOST's own key (HTTP 401/403): OCR cannot run here
 * until the operator replaces the key. A host fault, so an
 * OcrConfigurationError — the `ocr` tool and the IFW document reader answer
 * it as OCR unavailable (503), never with Mistral's own body. The message
 * says the fault is not the caller's.
 */
export declare class OcrHostKeyRejectedError extends OcrConfigurationError {
    readonly upstreamStatus: number;
    constructor(upstreamStatus: number);
}
/** Whether this host can run OCR: its own `ocr` capability, or a Mistral key. */
export declare function isOcrConfigured(ctx: ConnectorContext): Promise<boolean>;
/**
 * Run OCR over a PDF/image/document via Mistral Document AI, using the host's
 * cache for 24h. Extracted images (base64) are returned only when
 * `include_images` is true — the default response is text-only, with
 * `imageCount` reporting what was extracted. Throws OcrInputError for bad
 * input, OcrNotConfiguredError when the host has no Mistral key, and
 * RateLimitError / ProviderKeyInvalidError / APIError for Mistral's own
 * answers. Consumed by the `ocr` tool and the IFW document reader, which
 * share the cache.
 */
export declare function runOcr(ctx: ConnectorContext, input: OcrRequestInput): Promise<OcrResponse>;
/**
 * The settings-card test call on the host's Mistral key: the free
 * `GET /v1/models` on Mistral's own API, or a one-page `POST /v1/ocr` of a
 * 1x1 PNG on any other `baseUrl`. Answers `{ ok, message }` and never
 * throws — a missing key, an invalid base URL, a rejected key, a rate limit
 * and a network failure are all a red card with a reason. Not cached.
 */
export declare function verifyKey(ctx: ConnectorContext): Promise<OcrKeyVerdict>;
//# sourceMappingURL=ocr.d.ts.map