import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { createFakeHost, hostCredentials, type FakeHost } from '../__tests__/fake-host.js';
import { createConnectors } from '../index.js';
import { formatDpmaPublicationWeek, isDpmaExtractPeriod, parseDpmaPublicationWeek } from './period.js';
import { DPMA_WEEKLY_PRODUCTS, type DpmaDownload, type DpmaWeeklyProduct } from './types.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

const BASE = 'https://dpmaconnect.dpma.de/dpmaws/rest-services/DPMAregisterPatService';

const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n');

function linked(answer: (url: string) => Response | Promise<Response>): { host: FakeHost; fetch: ReturnType<typeof vi.fn> } {
	const fetch = vi.fn(async (input: string | URL) => answer(String(input)));
	const host = createFakeHost({ fetch, credentials: { dpma: hostCredentials<'dpma'>({ username: 'testuser', password: 'testuser' }) } });
	return { host, fetch };
}

/** A body that arrives in chunks, to check that a stream does not read it all before it answers. */
function chunked(chunks: Uint8Array[]): { body: ReadableStream<Uint8Array>; pulled: () => number } {
	let index = 0;
	const body = new ReadableStream<Uint8Array>({
		pull(controller) {
			const chunk = chunks[index++];
			if (chunk === undefined) controller.close();
			else controller.enqueue(chunk);
		},
	});
	return { body, pulled: () => index };
}

async function bytesOf(download: DpmaDownload): Promise<Uint8Array> {
	return new Uint8Array(await new Response(download.stream).arrayBuffer());
}

describe('the publication week helpers', () => {
	it('formats a year and a week as YYYYWW', () => {
		expect(formatDpmaPublicationWeek(2024, 45)).toBe('202445');
		expect(formatDpmaPublicationWeek(2025, 1)).toBe('202501');
		expect(formatDpmaPublicationWeek(804, 53)).toBe('080453');
	});

	it('refuses a week or a year out of range', () => {
		for (const [year, week] of [
			[2024, 0],
			[2024, 54],
			[0, 10],
			[2024, 1.5],
			[10000, 1],
		] as const) {
			expect(formatDpmaPublicationWeek(year, week)).toBeUndefined();
		}
	});

	it('gives week 53 only to a year that has 53 ISO weeks', () => {
		expect(formatDpmaPublicationWeek(2020, 53)).toBe('202053');
		expect(formatDpmaPublicationWeek(2026, 53)).toBe('202653');
		expect(formatDpmaPublicationWeek(2015, 53)).toBe('201553');
		for (const year of [2025, 2024, 2021, 800]) expect(formatDpmaPublicationWeek(year, 53)).toBeUndefined();
		expect(parseDpmaPublicationWeek('202653')).toEqual({ year: 2026, week: 53 });
		expect(parseDpmaPublicationWeek('202553')).toBeUndefined();
	});

	it('parses YYYYWW', () => {
		expect(parseDpmaPublicationWeek('202445')).toEqual({ year: 2024, week: 45 });
		for (const value of ['20244', '2024455', '2024AB', '202400', '202454', '000010', ' 202445']) expect(parseDpmaPublicationWeek(value)).toBeUndefined();
	});

	it('knows the periods of a register extract', () => {
		for (const period of ['daily', 'weekly', 'monthly', 'yearly']) expect(isDpmaExtractPeriod(period)).toBe(true);
		for (const period of ['hourly', 'Daily', '']) expect(isDpmaExtractPeriod(period)).toBe(false);
	});
});

describe('the weekly downloads', () => {
	const paths: Record<DpmaWeeklyProduct, string> = {
		disclosureDocumentsXml: 'getOffenlegungsschriften_Volltext_XML',
		patentSpecificationsXml: 'getPatentschriften_Volltext_XML',
		utilityModelsXml: 'getGebrauchsmuster_Volltext_XML',
		europeanPatentSpecificationsXml: 'getEuropaeischePatentschriften_Volltext_XML',
		publicationDataXml: 'getPublikationsdaten_XML',
		applicantCitationsXml: 'getAnmelderzitate_XML',
		disclosureDocumentsPdf: 'getOffenlegungsschriften_Komplett_PDF',
		patentSpecificationsPdf: 'getPatentschriften_Komplett_PDF',
		europeanPatentSpecificationsPdf: 'getEuropaeischePatentschriften_Komplett_PDF',
		utilityModelsPdf: 'getGebrauchsmuster_Komplett_PDF',
	};

	it('has the ten products of the patent service', () => {
		expect(Object.keys(DPMA_WEEKLY_PRODUCTS).sort()).toEqual(Object.keys(paths).sort());
	});

	it.each(Object.entries(paths))('%s: downloads the ZIP of one week from %s', async (product, path) => {
		const { host, fetch } = linked(() => new Response(ZIP));
		const result = await createConnectors(host).dpma.getWeeklyDownload(product as DpmaWeeklyProduct, 2024, 5);
		expect(result).toEqual({ ok: true, data: ZIP });
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/${path}/202405`);
	});

	it('reports a week with no data', async () => {
		const { host } = linked(() => new Response(fixture('data_not_available.xml')));
		expect(await createConnectors(host).dpma.getWeeklyDownload('utilityModelsXml', 2024, 5)).toMatchObject({ ok: false, error: { kind: 'not_available', status: 200 } });
	});

	it('refuses a bad week or product without a request', async () => {
		const { host, fetch } = linked(() => new Response(ZIP));
		const { dpma } = createConnectors(host);
		expect(await dpma.getWeeklyDownload('utilityModelsXml', 2024, 54)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(await dpma.getWeeklyDownload('trademarks' as never, 2024, 5)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(await dpma.streamWeeklyDownload('utilityModelsXml', 0, 5)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(fetch).not.toHaveBeenCalled();
	});

	it('reports a body that is not a ZIP as malformed', async () => {
		const { host } = linked(() => new Response('maintenance'));
		expect(await createConnectors(host).dpma.getWeeklyDownload('utilityModelsPdf', 2024, 5)).toMatchObject({ ok: false, error: { kind: 'malformed' } });
	});

	it('needs the four bytes of a ZIP signature, not only PK', async () => {
		const empty = new Uint8Array(22);
		empty.set([0x50, 0x4b, 0x05, 0x06]);
		for (const [body, ok] of [
			[new Uint8Array([0x50, 0x4b]), false],
			[new TextEncoder().encode('PK is not a ZIP'), false],
			[new Uint8Array([0x50, 0x4b, 0x07, 0x08, 0, 0]), false],
			[empty, true],
			[ZIP, true],
		] as const) {
			const { host } = linked(() => new Response(body));
			const { dpma } = createConnectors(host);
			expect((await dpma.getWeeklyDownload('utilityModelsXml', 2024, 5)).ok).toBe(ok);
			expect((await dpma.streamWeeklyDownload('utilityModelsXml', 2024, 5)).ok).toBe(ok);
		}
	});

	it('streams a download: it answers after the first chunk and gives every byte', async () => {
		const chunks = [new Uint8Array(4096), new Uint8Array(4096).fill(1), new Uint8Array(4096).fill(2), new Uint8Array(4096).fill(3)];
		chunks[0]!.set(ZIP);
		const whole = new Uint8Array(4 * 4096);
		chunks.forEach((chunk, index) => whole.set(chunk, index * 4096));
		const { body, pulled } = chunked(chunks);
		const { host, fetch } = linked(
			() => new Response(body, { headers: { 'Content-Type': 'application/zip', 'Content-Length': '16384', 'Content-Disposition': 'attachment; filename="gbm_vt_u_st36_202405.zip"' } }),
		);
		const result = await createConnectors(host).dpma.streamWeeklyDownload('utilityModelsXml', 2024, 5);
		if (!result.ok) throw new Error(result.error.message);
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/getGebrauchsmuster_Volltext_XML/202405`);
		expect(result.data).toMatchObject({ contentType: 'application/zip', contentLength: 16384, fileName: 'gbm_vt_u_st36_202405.zip' });
		// The client read only what it needs to check the start, not the whole body.
		expect(pulled()).toBeLessThanOrEqual(2);
		expect(await bytesOf(result.data)).toEqual(whole);
	});

	it('streams a failure answer as a failure, not as data', async () => {
		const { host } = linked(() => new Response(fixture('data_not_available.xml')));
		expect(await createConnectors(host).dpma.streamWeeklyDownload('publicationDataXml', 2024, 5)).toMatchObject({ ok: false, error: { kind: 'not_available' } });
		const refused = linked(() => new Response(fixture('auth_error.xml')));
		expect(await createConnectors(refused.host).dpma.streamWeeklyDownload('publicationDataXml', 2024, 5)).toMatchObject({ ok: false, error: { kind: 'auth' } });
		const down = linked(() => new Response('Service Unavailable', { status: 503 }));
		expect(await createConnectors(down.host).dpma.streamWeeklyDownload('publicationDataXml', 2024, 5)).toMatchObject({ ok: false, error: { kind: 'upstream', status: 503 } });
	});
});

describe('the register extract as a stream', () => {
	it('streams the ZIP of a period', async () => {
		const { host, fetch } = linked(() => new Response(ZIP));
		const result = await createConnectors(host).dpma.streamRegisterExtract('2026-11-16', 'weekly');
		if (!result.ok) throw new Error(result.error.message);
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/getRegisterabzuege/2026-11-16/weekly`);
		expect(await bytesOf(result.data)).toEqual(ZIP);
	});

	it('refuses a bad date or period without a request', async () => {
		const { host, fetch } = linked(() => new Response(ZIP));
		const { dpma } = createConnectors(host);
		expect(await dpma.streamRegisterExtract('16.11.2026', 'daily')).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(await dpma.streamRegisterExtract('2026-11-16', 'hourly' as never)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('one publication as a PDF', () => {
	it.each([
		['getPublicationPdf', 'getPatentpublikation_PDF'],
		['getSearchableFullText', 'getRecherchierbarerVolltext'],
	] as const)('%s reads %s/{documentId}', async (call, path) => {
		const { host, fetch } = linked(() => new Response(PDF, { headers: { 'Content-Type': 'application/pdf' } }));
		const result = await createConnectors(host).dpma[call](' de 10 2023 000 001 a1 ');
		expect(result).toEqual({ ok: true, data: PDF });
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/${path}/DE102023000001A1`);
	});

	it('refuses a value that is not a document id without a request', async () => {
		const { host, fetch } = linked(() => new Response(PDF));
		for (const value of ['', '102023000001', '../version', 'DE102023000001A1/x']) {
			expect(await createConnectors(host).dpma.getPublicationPdf(value)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		}
		expect(fetch).not.toHaveBeenCalled();
	});

	it('reports a document that the DPMA does not have', async () => {
		const missing = linked(() => new Response('', { status: 404 }));
		expect(await createConnectors(missing.host).dpma.getSearchableFullText('DE102023000001A1')).toMatchObject({ ok: false, error: { kind: 'not_available', status: 404 } });
		const named = linked(() => new Response(fixture('data_not_available.xml')));
		expect(await createConnectors(named.host).dpma.getPublicationPdf('DE102023000001A1')).toMatchObject({ ok: false, error: { kind: 'not_available' } });
	});

	it('reports a body that is not a PDF as malformed', async () => {
		const { host } = linked(() => new Response(ZIP));
		expect(await createConnectors(host).dpma.getPublicationPdf('DE102023000001A1')).toMatchObject({ ok: false, error: { kind: 'malformed' } });
	});
});

describe('the time limit', () => {
	/** A body that sends one chunk and then stalls until the request is stopped. */
	function stalled(signal: AbortSignal | null | undefined): ReadableStream<Uint8Array> {
		return new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(ZIP);
				signal?.addEventListener('abort', () => controller.error(new DOMException('The operation was aborted.', 'AbortError')));
			},
		});
	}

	it('covers the body of a buffered download', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			const fetch = vi.fn(async (_input: string | URL, init?: RequestInit) => new Response(stalled(init?.signal)));
			const host = createFakeHost({ fetch, credentials: { dpma: hostCredentials<'dpma'>({ username: 'testuser', password: 'testuser' }) } });
			const pending = createConnectors(host).dpma.getWeeklyDownload('utilityModelsPdf', 2024, 5);
			await vi.advanceTimersByTimeAsync(10 * 60_000);
			expect(await pending).toMatchObject({ ok: false, error: { kind: 'upstream', status: 200 } });
		} finally {
			vi.useRealTimers();
		}
	});

	/** A ZIP body: a 2 KB head, then it stalls until the request is aborted. */
	function slowZip(signal: AbortSignal | null | undefined): ReadableStream<Uint8Array> {
		const head = new Uint8Array(2048);
		head.set(ZIP);
		return new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(head);
				signal?.addEventListener('abort', () => controller.error(new DOMException('The operation was aborted.', 'AbortError')));
			},
		});
	}

	it('stops a stream that sends nothing for a minute, and aborts the request', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			let signal: AbortSignal | null | undefined;
			const fetch = vi.fn(async (_input: string | URL, init?: RequestInit) => {
				signal = init?.signal;
				return new Response(slowZip(init?.signal));
			});
			const host = createFakeHost({ fetch, credentials: { dpma: hostCredentials<'dpma'>({ username: 'testuser', password: 'testuser' }) } });
			const answer = await createConnectors(host).dpma.streamWeeklyDownload('utilityModelsPdf', 2024, 5);
			if (!answer.ok) throw new Error(answer.error.message);
			const read = bytesOf(answer.data).then(
				() => 'ended',
				(error: unknown) => (error instanceof Error ? error.message : String(error)),
			);
			await vi.advanceTimersByTimeAsync(60_000);
			expect(await read).toMatch(/DPMA sent no data for 60 seconds/);
			expect(signal?.aborted).toBe(true);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it('does not stop a stream that is slow but keeps sending', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			// A 2 KB head, then one 512-byte chunk each 40 seconds, then the end.
			const head = new Uint8Array(2048);
			head.set(ZIP);
			const fetch = vi.fn(async () => {
				let sent = 0;
				return new Response(
					new ReadableStream<Uint8Array>({
						start(controller) {
							controller.enqueue(head);
						},
						pull(controller) {
							return new Promise<void>((resolve) => {
								setTimeout(() => {
									if (sent++ === 3) controller.close();
									else controller.enqueue(new Uint8Array(512));
									resolve();
								}, 40_000);
							});
						},
					}),
				);
			});
			const host = createFakeHost({ fetch, credentials: { dpma: hostCredentials<'dpma'>({ username: 'testuser', password: 'testuser' }) } });
			const answer = await createConnectors(host).dpma.streamWeeklyDownload('utilityModelsPdf', 2024, 5);
			if (!answer.ok) throw new Error(answer.error.message);
			const read = bytesOf(answer.data);
			await vi.advanceTimersByTimeAsync(200_000);
			expect((await read).length).toBe(2048 + 3 * 512);
		} finally {
			vi.useRealTimers();
		}
	});

	it('leaves no timer after a call, also after a stream answered', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			const { host } = linked(() => new Response(ZIP));
			const { dpma } = createConnectors(host);
			expect(await dpma.getWeeklyDownload('utilityModelsPdf', 2024, 5)).toMatchObject({ ok: true });
			expect(await dpma.streamWeeklyDownload('utilityModelsPdf', 2024, 5)).toMatchObject({ ok: true });
			expect(await dpma.searchRegister('TI=x')).toMatchObject({ ok: false });
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});
});
