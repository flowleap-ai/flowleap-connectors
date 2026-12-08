import type { ConnectorContext } from '../context.js';
import type { ConnectorOcr } from '../host.js';
export { runOcr, verifyKey, isOcrConfigured, OcrInputError, OcrNotConfiguredError, OcrConfigurationError, OcrHostKeyRejectedError, OCR_MODEL, OCR_CACHE_TTL, OCR_RESPONSE_SHAPE_VERSION, OCR_SUPPORTED_FORMATS, MISTRAL_API_BASE, type OcrRequestInput, type OcrResponse, type OcrPage, type OcrImage, type OcrKeyVerdict, } from './ocr.js';
export { ocrInputSchema, type OcrInput } from './schema.js';
/**
 * The OCR an internal caller runs (the IFW document reader), in this order:
 * the host's own `ocr` capability when it supplies one; else the package
 * client when the host holds a `mistral` credential; else nothing — the
 * caller answers its existing not-configured error (`ocr_unavailable`).
 */
export declare function resolveOcr(ctx: ConnectorContext): Promise<ConnectorOcr | undefined>;
//# sourceMappingURL=index.d.ts.map