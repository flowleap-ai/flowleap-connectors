/*---------------------------------------------------------------------------------------------
 *  Direct tests for the OCR module (src/lib/ocr/) — exercised through the
 *  module interface with a fake Mistral SDK and a fake cache: no Express, no
 *  live Mistral calls (#108).
 *
 *  Covers: the happy path for URL and base64 inputs (exact response shape,
 *  document construction, image extraction incl. data-URL stripping and
 *  snake_case API fields), the 24h cache (hit and store), input error mapping
 *  (missing_input / missing_filename / unsupported_file_type), Mistral error
 *  normalization (429 → RateLimitError, 4xx/5xx → APIError, unknown → raw),
 *  the missing-key error, capability metadata, and the shared input schema.
 *--------------------------------------------------------------------------------------------*/

import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

const { processMock, getFromCacheMock, setInCacheMock } = vi.hoisted(() => ({
	processMock: vi.fn(),
	getFromCacheMock: vi.fn(),
	setInCacheMock: vi.fn(),
}));

vi.mock('@mistralai/mistralai', () => ({
	Mistral: class {
		ocr = { process: processMock };
	},
}));

vi.mock('../../src/lib/cache.js', () => ({
	getCacheKey: (endpoint: string, params: unknown) => `${endpoint}:${JSON.stringify(params)}`,
	getFromCache: getFromCacheMock,
	setInCache: setInCacheMock,
}));

import {
	runOcr,
	OcrInputError,
	isOcrConfigured,
	OCR_MODEL,
	OCR_SUPPORTED_FORMATS,
	ocrInputSchema,
} from '../../src/lib/ocr/index.js';
import { RateLimitError, APIError } from '../../src/lib/fetch-with-retry.js';

const ORIGINAL_MISTRAL_KEY = process.env.MISTRAL_API_KEY;

beforeEach(() => {
	vi.clearAllMocks();
	getFromCacheMock.mockReturnValue(undefined);
	process.env.MISTRAL_API_KEY = 'test-mistral-key';
});

afterAll(() => {
	if (ORIGINAL_MISTRAL_KEY === undefined) delete process.env.MISTRAL_API_KEY;
	else process.env.MISTRAL_API_KEY = ORIGINAL_MISTRAL_KEY;
});

describe('runOcr — happy path', () => {
	it('processes a URL-based PDF and returns the legacy response shape', async () => {
		processMock.mockResolvedValue({
			pages: [
				{ markdown: 'Page one', dimensions: { width: 100, height: 200 } },
				{ markdown: 'Page two' },
			],
		});

		const result = await runOcr({ url: 'https://example.com/spec.pdf' });

		expect(result).toEqual({
			success: true,
			filename: 'https://example.com/spec.pdf',
			pages: [
				{
					pageNumber: 1,
					markdown: 'Page one',
					dimensions: { width: 100, height: 200 },
					images: undefined,
				},
				{ pageNumber: 2, markdown: 'Page two', dimensions: undefined, images: undefined },
			],
			markdown: 'Page one\n\n---\n\nPage two',
			images: [],
			imageCount: 0,
			pageCount: 2,
			model: 'mistral-ocr-latest',
			processingTimeMs: expect.any(Number),
			cached: false,
		});

		expect(processMock).toHaveBeenCalledWith({
			model: 'mistral-ocr-latest',
			document: { type: 'document_url', documentUrl: 'https://example.com/spec.pdf' },
			includeImageBase64: true,
		});
		// Stored in the shared cache for 24h.
		expect(setInCacheMock).toHaveBeenCalledTimes(1);
		expect(setInCacheMock.mock.calls[0][1]).toMatchObject({ success: true, pageCount: 2 });
		expect(setInCacheMock.mock.calls[0][2]).toBe(86400);
	});

	it('sends a base64 image as an image_url data URL with the right MIME type', async () => {
		processMock.mockResolvedValue({ pages: [{ markdown: 'A figure' }] });

		await runOcr({ file: 'QUJDRA==', filename: 'figure-1.PNG' });

		expect(processMock).toHaveBeenCalledWith({
			model: 'mistral-ocr-latest',
			document: { type: 'image_url', imageUrl: 'data:image/png;base64,QUJDRA==' },
			includeImageBase64: true,
		});
	});

	it('sends a URL-based image as image_url (not document_url)', async () => {
		processMock.mockResolvedValue({ pages: [] });

		await runOcr({ url: 'https://example.com/drawing.jpg' });

		expect(processMock).toHaveBeenCalledWith(
			expect.objectContaining({
				document: { type: 'image_url', imageUrl: 'https://example.com/drawing.jpg' },
			})
		);
	});

	it('extracts images, stripping data-URL prefixes and accepting snake_case API fields', async () => {
		processMock.mockResolvedValue({
			pages: [
				{
					markdown: 'With images',
					images: [
						{ id: 'img-a', imageBase64: 'data:image/jpeg;base64,QUJD' },
						{ image_base64: 'REVG', mime_type: 'image/png' },
						{ id: 'no-data' }, // no base64 payload → skipped
					],
				},
			],
		});

		const result = await runOcr({
			url: 'https://example.com/figures.pdf',
			include_images: true,
		});

		const expectedImages = [
			{ id: 'img-a', base64: 'QUJD', mimeType: 'image/jpeg' },
			{ id: 'img-1', base64: 'REVG', mimeType: 'image/png' },
		];
		expect(result.images).toEqual(expectedImages);
		expect(result.pages[0].images).toEqual(expectedImages);
		expect(result.imageCount).toBe(2);
	});

	it('is text-only by default: images stripped, imageCount reports them, full result cached', async () => {
		processMock.mockResolvedValue({
			pages: [
				{
					markdown: 'With images',
					images: [{ id: 'img-a', imageBase64: 'data:image/jpeg;base64,QUJD' }],
				},
			],
		});

		const result = await runOcr({ url: 'https://example.com/figures.pdf' });

		expect(result.images).toEqual([]);
		expect(result.pages[0].images).toBeUndefined();
		expect(result.imageCount).toBe(1);
		expect(result.markdown).toBe('With images');
		// The cache keeps the FULL image-laden response, so a later
		// include_images call costs no second OCR.
		expect(setInCacheMock.mock.calls[0][1].images).toEqual([
			{ id: 'img-a', base64: 'QUJD', mimeType: 'image/jpeg' },
		]);
	});
});

describe('runOcr — cache', () => {
	it('returns the cached result with cached: true and zero processing time', async () => {
		const cachedResponse = {
			success: true,
			filename: 'https://example.com/cached.pdf',
			pages: [],
			markdown: '',
			images: [],
			pageCount: 0,
			model: 'mistral-ocr-latest',
			processingTimeMs: 1234,
		};
		getFromCacheMock.mockReturnValue(cachedResponse);

		const result = await runOcr({ url: 'https://example.com/cached.pdf' });

		expect(result).toEqual({
			...cachedResponse,
			cached: true,
			processingTimeMs: 0,
			imageCount: 0,
		});
		expect(processMock).not.toHaveBeenCalled();
		expect(setInCacheMock).not.toHaveBeenCalled();
	});

	it('a cache hit honors include_images against the stored full response', async () => {
		const storedImage = { id: 'img-a', base64: 'QUJD', mimeType: 'image/jpeg' };
		const cachedResponse = {
			success: true,
			filename: 'https://example.com/cached.pdf',
			pages: [{ pageNumber: 1, markdown: 'Cached', images: [storedImage] }],
			markdown: 'Cached',
			images: [storedImage],
			pageCount: 1,
			model: 'mistral-ocr-latest',
			processingTimeMs: 1234,
		};
		getFromCacheMock.mockReturnValue(cachedResponse);

		const textOnly = await runOcr({ url: 'https://example.com/cached.pdf' });
		expect(textOnly.images).toEqual([]);
		expect(textOnly.pages[0].images).toBeUndefined();
		expect(textOnly.imageCount).toBe(1);

		const withImages = await runOcr({
			url: 'https://example.com/cached.pdf',
			include_images: true,
		});
		expect(withImages.images).toEqual([storedImage]);
		expect(withImages.pages[0].images).toEqual([storedImage]);
	});
});

describe('runOcr — input errors (OcrInputError with stable codes)', () => {
	it('neither file nor url → missing_input', async () => {
		await expect(runOcr({})).rejects.toMatchObject({
			name: 'OcrInputError',
			code: 'missing_input',
			message: 'Either "file" (base64) or "url" is required',
		});
	});

	it('file without filename → missing_filename', async () => {
		await expect(runOcr({ file: 'QUJD' })).rejects.toMatchObject({
			code: 'missing_filename',
			message: '"filename" is required when providing base64 file',
		});
	});

	it('unsupported extension → unsupported_file_type', async () => {
		await expect(runOcr({ url: 'https://example.com/notes.txt' })).rejects.toMatchObject({
			code: 'unsupported_file_type',
		});
		expect(processMock).not.toHaveBeenCalled();
	});

	it('OcrInputError is an Error subclass', async () => {
		await expect(runOcr({})).rejects.toBeInstanceOf(OcrInputError);
	});
});

describe('runOcr — Mistral error normalization', () => {
	it('429 from the SDK → RateLimitError', async () => {
		processMock.mockRejectedValue(Object.assign(new Error('rate limit exceeded'), { statusCode: 429 }));
		await expect(runOcr({ url: 'https://example.com/a.pdf' })).rejects.toBeInstanceOf(RateLimitError);
	});

	it('HTTP-status failures → APIError with the upstream status', async () => {
		processMock.mockRejectedValue(Object.assign(new Error('server exploded'), { statusCode: 502 }));
		const error = await runOcr({ url: 'https://example.com/b.pdf' }).catch((e) => e);
		expect(error).toBeInstanceOf(APIError);
		expect((error as APIError).statusCode).toBe(502);
	});

	it('statusless failures propagate raw', async () => {
		const weird = new Error('socket hangup');
		processMock.mockRejectedValue(weird);
		await expect(runOcr({ url: 'https://example.com/c.pdf' })).rejects.toBe(weird);
	});

	it('missing MISTRAL_API_KEY → plain Error naming the variable', async () => {
		delete process.env.MISTRAL_API_KEY;
		await expect(runOcr({ url: 'https://example.com/d.pdf' })).rejects.toThrow(/MISTRAL_API_KEY/);
		expect(processMock).not.toHaveBeenCalled();
	});
});

describe('capability metadata', () => {
	it('isOcrConfigured tracks the Mistral key', () => {
		expect(isOcrConfigured()).toBe(true);
		delete process.env.MISTRAL_API_KEY;
		expect(isOcrConfigured()).toBe(false);
	});

	it('exposes the model and the supported formats in health-probe order', () => {
		expect(OCR_MODEL).toBe('mistral-ocr-latest');
		expect([...OCR_SUPPORTED_FORMATS]).toEqual([
			'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'docx', 'pptx',
		]);
	});
});

describe('ocrInputSchema — the shared validation source', () => {
	it('accepts a url-only request and strips unknown keys', () => {
		const parsed = ocrInputSchema.parse({ url: 'https://example.com/a.pdf', extra: 'nope' });
		expect(parsed).toEqual({ url: 'https://example.com/a.pdf' });
	});

	it('accepts file + filename', () => {
		expect(ocrInputSchema.safeParse({ file: 'QUJD', filename: 'a.pdf' }).success).toBe(true);
	});

	it('rejects an empty request on the file path with the legacy message', () => {
		const result = ocrInputSchema.safeParse({});
		expect(result.success).toBe(false);
		expect(result.error?.issues[0]).toMatchObject({
			path: ['file'],
			message: 'Either "file" (base64) or "url" is required',
		});
	});

	it('empty-string file behaves like an absent file (legacy missing_input path)', () => {
		const result = ocrInputSchema.safeParse({ file: '' });
		expect(result.success).toBe(false);
		expect(result.error?.issues[0].message).toBe('Either "file" (base64) or "url" is required');
	});

	it('rejects file without filename on the filename path with the legacy message', () => {
		const result = ocrInputSchema.safeParse({ file: 'QUJD' });
		expect(result.success).toBe(false);
		expect(result.error?.issues[0]).toMatchObject({
			path: ['filename'],
			message: '"filename" is required when providing base64 file',
		});
	});

	it('rejects a malformed url', () => {
		const result = ocrInputSchema.safeParse({ url: 'not a url' });
		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(['url']);
	});
});
