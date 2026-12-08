/**
 * USPTO ODP File-Wrapper Documents
 *
 * Listing and text extraction for IFW (Image File Wrapper) documents —
 * office actions, responses, notices — via ODP's
 * `/patent/applications/{app}/documents` endpoint and the
 * `/download/applications/{app}/{documentIdentifier}.pdf` download path.
 *
 * The documents listing has its OWN envelope (`{ count, documentBag }`), unlike
 * the sibling sub-resources which share `{ count, patentFileWrapperDataBag }`.
 *
 * Text extraction chains download → OCR (`resolveOcr`, ../ocr/index.ts: the
 * host's own `ocr` capability when it supplies one, else the package's Mistral
 * client on the host's `mistral` credential, ADR 0019 C3a): most IFW
 * documents are scanned images with no text layer, so OCR is the only reliable
 * path to their content. The download follows ODP's 302 redirect to a signed
 * data-documents.uspto.gov URL (fetch follows it transparently). OCR results
 * ride the OCR client's 24h content-hash cache; the read_application_document
 * tool (../tools/office-tools.ts, #334) adds the outer app+documentIdentifier
 * cache so cache hits skip the download entirely (IFW documents are immutable
 * once filed).
 */
import type { ConnectorContext } from '../context.js';
import { type ODPSearchError } from './patent-search.js';
export interface ODPDownloadOption {
    mimeTypeIdentifier: string;
    downloadUrl: string;
    pageTotalQuantity?: number;
    [key: string]: unknown;
}
export interface ODPDocumentRecord {
    applicationNumberText: string;
    officialDate?: string;
    documentIdentifier: string;
    documentCode?: string;
    documentCodeDescriptionText?: string;
    /** "INCOMING" (applicant → office) or "OUTGOING" (office → applicant). */
    directionCategory?: string;
    downloadOptionBag?: ODPDownloadOption[];
    [key: string]: unknown;
}
export interface ODPDocumentsResponse {
    count: number;
    documentBag: ODPDocumentRecord[];
    requestIdentifier?: string;
}
export type ODPDocumentsResult = {
    ok: true;
    data: ODPDocumentsResponse;
} | {
    ok: false;
    error: ODPSearchError;
};
/**
 * List the IFW documents for an application. 404 → empty bag (clean result for
 * callers); other upstream failures parse into the shared ODPSearchError.
 */
export declare function getODPApplicationDocuments(ctx: ConnectorContext, applicationNumberText: string): Promise<ODPDocumentsResult>;
export interface ODPDocumentText {
    applicationNumberText: string;
    documentIdentifier: string;
    pageCount: number;
    /** Markdown-formatted text of the whole document (pages joined by `---`). */
    markdown: string;
    /** OCR model that produced the text. */
    model: string;
}
/**
 * Fetch an IFW document and extract its text: download the PDF, OCR it via
 * Mistral, return markdown only (extracted images are dropped — file-wrapper
 * consumers want the text, and base64 images would bloat agent context).
 *
 * Throws typed errors for the unified-envelope chokepoint (mapProviderError):
 * UpstreamError for ODP-side failures (503 odp_api_key_missing, 404
 * document_not_found, 413 document_too_large, parsed upstream errors, 503
 * ocr_unavailable when no OCR resolves on this host or its OCR has no key);
 * RateLimitError/APIError from download or OCR propagate as themselves.
 */
export declare function getODPDocumentText(ctx: ConnectorContext, applicationNumberText: string, documentIdentifier: string): Promise<ODPDocumentText>;
//# sourceMappingURL=documents.d.ts.map