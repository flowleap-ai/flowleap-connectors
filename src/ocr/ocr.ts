/*---------------------------------------------------------------------------------------------
 *  OCR capability module (PRD #105, fan-out #108).
 *
 *  The single seam for OCR over PDF/image/office documents via Mistral
 *  Document AI (mistral-ocr-latest). Returns markdown-formatted text that
 *  preserves document structure, plus any extracted images (base64). Results
 *  are cached for 24 hours — OCR output never changes for the same input.
 *
 *  One thin adapter consumes this module: src/tools/registry.ts → the `ocr`
 *  tool, plus the server_info `ocr` configured verdict (the /v1/ocr route and
 *  its health probe retired under ADR 0013).
 *
 *  Both surfaces validate input with the shared zod schema in ./schema.ts.
 *  Failures the caller can fix are raised as OcrInputError (with a stable
 *  `code`); Mistral upstream failures are normalized to RateLimitError /
 *  APIError; a missing MISTRAL_API_KEY surfaces as a plain Error mentioning
 *  the variable name (both adapters map it to their 503 shape).
 *--------------------------------------------------------------------------------------------*/

import { Mistral } from '@mistralai/mistralai';
import crypto from 'crypto';
import { config } from '../../config.js';
import { getCacheKey, getFromCache, setInCache } from '../cache.js';
import { RateLimitError, APIError } from '../fetch-with-retry.js';

// Cache TTL for OCR (24 hours - OCR results never change for same file)
const OCR_CACHE_TTL = 86400;

/** The Mistral Document AI model this module drives (SDK alias). */
export const OCR_MODEL = 'mistral-ocr-latest';

/** File extensions the module accepts, in the order the health probe reports. */
export const OCR_SUPPORTED_FORMATS = [
	'pdf',
	'png',
	'jpg',
	'jpeg',
	'gif',
	'webp',
	'avif',
	'docx',
	'pptx',
] as const;

/** Whether the Mistral API key is configured (the capability's health signal). */
export function isOcrConfigured(): boolean {
	return !!config.llm.mistralApiKey;
}

// Initialize Mistral client
const getMistralClient = (): Mistral => {
	const apiKey = config.llm.mistralApiKey;
	if (!apiKey) {
		throw new Error('MISTRAL_API_KEY environment variable is required for OCR');
	}
	return new Mistral({ apiKey });
};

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
	markdown: string; // Combined markdown from all pages
	images: OcrImage[]; // All extracted images (empty unless include_images)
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

/** Bad OCR input the caller can fix (missing file/url, missing filename, unsupported type). */
export class OcrInputError extends Error {
	constructor(message: string, public code: string) {
		super(message);
		this.name = 'OcrInputError';
	}
}

/**
 * Shape one OCR result for the caller. The cache always holds the full
 * image-laden response (one Mistral call serves both image and text-only
 * consumers); images are stripped on the way out unless the caller asked for
 * them. `imageCount` always reports how many images the document yielded, so
 * a text-only caller knows a re-run with include_images would return them.
 */
function presentOcrResponse(response: OcrResponse, includeImages: boolean): OcrResponse {
	const imageCount = response.images.length;
	if (includeImages) {
		return { ...response, imageCount };
	}
	return {
		...response,
		imageCount,
		images: [],
		pages: response.pages.map((page) => ({ ...page, images: undefined })),
	};
}

/**
 * Run OCR over a PDF/image/document via Mistral Document AI, using the shared
 * 24h cache. Extracted images (base64) are returned only when
 * `include_images` is true — the default response is text-only, with
 * `imageCount` reporting what was extracted. Throws OcrInputError for bad
 * input, RateLimitError/APIError for upstream failures, and a plain Error
 * mentioning MISTRAL_API_KEY when the key is unset. Consumed by the `ocr`
 * tool and the IFW document reader, which share the cache.
 */
export async function runOcr(input: OcrRequestInput): Promise<OcrResponse> {
	const startTime = Date.now();
	const { file, filename, url } = input;
	const includeImages = input.include_images ?? false;

	// Validate input (defense in depth: both adapters already validate with the
	// shared zod schema, but the module stays safe for direct callers).
	if (!file && !url) {
		throw new OcrInputError('Either "file" (base64) or "url" is required', 'missing_input');
	}

	if (file && !filename) {
		throw new OcrInputError('"filename" is required when providing base64 file', 'missing_filename');
	}

	// Determine document type from filename or URL
	const docName = filename || url!;
	const isPdf = /\.pdf$/i.test(docName);
	const isImage = /\.(png|jpg|jpeg|gif|webp|avif)$/i.test(docName);
	const isDocument = /\.(docx|pptx)$/i.test(docName);

	if (!isPdf && !isImage && !isDocument) {
		throw new OcrInputError(
			'Unsupported file type. Supported: PDF, PNG, JPG, JPEG, GIF, WEBP, AVIF, DOCX, PPTX',
			'unsupported_file_type'
		);
	}

	// Create cache key from file content hash or URL
	const cacheInput = file
		? crypto.createHash('md5').update(file).digest('hex')
		: url;
	const cacheKey = getCacheKey('ocr', { input: cacheInput });

	// Check cache first
	const cached = getFromCache<OcrResponse>(cacheKey);
	if (cached) {
		console.log(`[OCR] Cache HIT for: ${docName}`);
		return presentOcrResponse({ ...cached, cached: true, processingTimeMs: 0 }, includeImages);
	}

	console.log(`[OCR] Processing ${isPdf ? 'PDF' : isImage ? 'image' : 'document'}: ${docName}`);

	// Get Mistral client (throws a plain Error mentioning MISTRAL_API_KEY if unset)
	const client = getMistralClient();

	// Build the document object for Mistral API
	let document: { type: string; documentUrl?: string; imageUrl?: string };

	if (url) {
		// URL-based input
		if (isImage) {
			document = { type: 'image_url', imageUrl: url };
		} else {
			document = { type: 'document_url', documentUrl: url };
		}
	} else {
		// Base64-based input
		const mimeType = getMimeType(filename!);
		const dataUrl = `data:${mimeType};base64,${file}`;

		if (isImage) {
			document = { type: 'image_url', imageUrl: dataUrl };
		} else {
			document = { type: 'document_url', documentUrl: dataUrl };
		}
	}

	// Call Mistral OCR API
	// Note: Model is "mistral-ocr-latest" (SDK alias) which maps to CX-9
	let ocrResponse;
	try {
		ocrResponse = await client.ocr.process({
			model: OCR_MODEL,
			document: document as any,
			includeImageBase64: true, // Include images for saving alongside markdown
		});
	} catch (error) {
		// Normalize Mistral SDK errors to the typed errors both callers map from.
		const errorObj = error as any;
		const statusCode = errorObj?.statusCode || errorObj?.status || errorObj?.code;
		const errorMessage = error instanceof Error ? error.message : 'Unknown error';

		if (statusCode === 429 || errorMessage.includes('rate limit') || errorMessage.includes('429')) {
			throw new RateLimitError('Mistral', undefined, errorMessage);
		}
		if (typeof statusCode === 'number' && statusCode >= 400) {
			throw new APIError('Mistral', statusCode, errorMessage);
		}
		throw error;
	}

	console.log(`[OCR] Raw response keys:`, Object.keys(ocrResponse));
	if (ocrResponse.pages?.[0]) {
		console.log(`[OCR] First page keys:`, Object.keys(ocrResponse.pages[0]));
		if (ocrResponse.pages[0].images?.[0]) {
			console.log(`[OCR] First image keys:`, Object.keys(ocrResponse.pages[0].images[0]));
		}
	}

	// Process response and extract images
	const allImages: OcrImage[] = [];
	const pages: OcrPage[] = (ocrResponse.pages || []).map((page: any, index: number) => {
		const pageImages: OcrImage[] = [];

		// Extract images from page if present
		if (page.images && Array.isArray(page.images)) {
			for (const img of page.images) {
				// Check both camelCase (SDK) and snake_case (API) field names
				const base64Data = img.imageBase64 || img.image_base64;
				if (base64Data) {
					let cleanBase64 = base64Data;
					let mimeType = img.mimeType || img.mime_type || 'image/jpeg';

					// Strip data URL prefix if present (e.g., "data:image/jpeg;base64,")
					if (cleanBase64.startsWith('data:')) {
						const match = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
						if (match) {
							mimeType = match[1];
							cleanBase64 = match[2];
							console.log(`[OCR] Stripped data URL prefix, mimeType: ${mimeType}`);
						}
					}

					const imageData: OcrImage = {
						id: img.id || `img-${allImages.length}`,
						base64: cleanBase64,
						mimeType: mimeType,
					};
					pageImages.push(imageData);
					allImages.push(imageData);
					console.log(`[OCR] Extracted image: ${imageData.id}, base64 length: ${cleanBase64.length}`);
				}
			}
		}

		return {
			pageNumber: index + 1,
			markdown: page.markdown || '',
			dimensions: page.dimensions,
			images: pageImages.length > 0 ? pageImages : undefined,
		};
	});

	const combinedMarkdown = pages.map(p => p.markdown).join('\n\n---\n\n');

	const response: OcrResponse = {
		success: true,
		filename: filename || url,
		pages,
		markdown: combinedMarkdown,
		images: allImages,
		pageCount: pages.length,
		model: OCR_MODEL,
		processingTimeMs: Date.now() - startTime,
	};

	console.log(`[OCR] Extracted ${allImages.length} images`);

	// Cache the FULL result (images included), whatever this caller asked
	// for — the next caller may want the images, and OCR output never changes
	// for the same input.
	setInCache(cacheKey, response, OCR_CACHE_TTL);
	console.log(`[OCR] Cached result for: ${docName}`);

	console.log(`[OCR] Completed: ${pages.length} pages in ${response.processingTimeMs}ms`);

	return presentOcrResponse({ ...response, cached: false }, includeImages);
}

/**
 * Get MIME type from filename
 */
function getMimeType(filename: string): string {
	const ext = filename.toLowerCase().split('.').pop();
	const mimeTypes: Record<string, string> = {
		pdf: 'application/pdf',
		png: 'image/png',
		jpg: 'image/jpeg',
		jpeg: 'image/jpeg',
		gif: 'image/gif',
		webp: 'image/webp',
		avif: 'image/avif',
		docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
	};
	return mimeTypes[ext || ''] || 'application/octet-stream';
}
