/**
 * The DPMAconnectPlus client for patents and utility models
 * (`DPMAregisterPatService`).
 *
 * Source: "DPMAconnect REST Web Services API", the interface description of
 * the DPMA. Every function sends HTTP Basic authentication. The DPMA sends
 * its failures as XML bodies, so each answer is read before its status
 * decides anything.
 *
 * The base URL is fixed. A host that must reach a different server (a test
 * double) rewrites the URL in `host.fetch`.
 *
 * The lookup by publication number, the streams and the weekly downloads
 * follow the Go client github.com/patent-dev/dpma-connect-plus
 * (`client_patent.go`, `client.go`; MIT licence, Copyright (c) Funktionslust
 * GmbH / patent.dev, read at commit 98bb7f7). The licence text is in
 * THIRD_PARTY_NOTICES.md of this package.
 */

import { throwIfClientGone, withClientAbort } from '../client-abort.js';
import type { ConnectorContext } from '../context.js';
import { ClientGoneError } from '../errors.js';
import { parseRetryAfter } from '../fetch-with-retry.js';
import type { CredentialLookup } from '../host.js';
import { isDpmaRegisteredNumber, parseDpmaPublicationNumber } from './numbers.js';
import { formatDpmaPublicationWeek, isDpmaExtractPeriod } from './period.js';
import {
	DPMA_WEEKLY_PRODUCTS,
	type DpmaDownload,
	type DpmaExtractPeriod,
	type DpmaFailure,
	type DpmaHitList,
	type DpmaRegisterRecord,
	type DpmaResult,
	type DpmaWeeklyProduct,
} from './types.js';
import { parseDpmaFailure, parseDpmaHitList, parseDpmaRegisterRecord } from './wire.js';

export const DPMA_BASE_URL = 'https://dpmaconnect.dpma.de/dpmaws/rest-services';
const PATENT_SERVICE = 'DPMAregisterPatService';

/** One search or one record. */
const READ_TIMEOUT_MS = 60_000;
/**
 * A register extract or a weekly download is a ZIP of a period. For a
 * buffered download the time limit covers the body. For a stream it stops at
 * the headers.
 */
const EXTRACT_TIMEOUT_MS = 10 * 60_000;
/** One publication as a PDF. */
const DOCUMENT_TIMEOUT_MS = 2 * 60_000;

const LEADING_NUMBER = /^[A-Z0-9]{5,20}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A publication as the DPMA names it in a path, for example `DE102023000001A1`. */
const DOCUMENT_ID = /^[A-Z]{2}\d+[A-Z]\d?$/;

export type DpmaCredentialLookup = CredentialLookup<'dpma'>;

/** Resolve the DPMA credential for the current call through the host. */
export async function resolveDpmaCredentials(ctx: ConnectorContext): Promise<DpmaCredentialLookup> {
	return ctx.host.credentials('dpma');
}

function fail(error: DpmaFailure): { readonly ok: false; readonly error: DpmaFailure } {
	return { ok: false, error };
}

/** A sent request with its HTTP headers. The time limit keeps running until `release`. */
interface Sent {
	readonly ok: true;
	readonly response: Response;
	readonly timeoutMs: number;
	/** True when the time limit stopped the request. */
	readonly timedOut: () => boolean;
	/** Stop the time limit. */
	readonly release: () => void;
}

type Answer = Sent | { readonly ok: false; readonly error: DpmaFailure };

/**
 * Send one authenticated GET. No retry: a refused login must not repeat.
 * The time limit covers the request and, through `readBody`, the body.
 */
async function dpmaGet(ctx: ConnectorContext, path: string, timeoutMs: number): Promise<Answer> {
	const { host } = ctx;
	const lookup = await resolveDpmaCredentials(ctx);
	if (lookup.status === 'missing') return fail({ kind: 'not_configured', message: 'No DPMAconnectPlus user name and password are configured.' });
	if (lookup.status === 'required') return fail({ kind: 'keys_required', message: 'DPMA data needs a DPMAconnectPlus access of your own.' });
	const { username, password } = lookup.credentials;
	throwIfClientGone(host);
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await host.fetch(`${DPMA_BASE_URL}/${PATENT_SERVICE}/${path}`, {
			method: 'GET',
			headers: { Authorization: `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}` },
			signal: withClientAbort(host, controller.signal),
		});
		return { ok: true, response, timeoutMs, timedOut: () => controller.signal.aborted, release: () => clearTimeout(timer) };
	} catch (error) {
		clearTimeout(timer);
		if (error instanceof ClientGoneError) throw error;
		throwIfClientGone(host);
		const message = controller.signal.aborted ? `DPMA did not answer in ${timeoutMs / 1000} seconds` : `DPMA is not reachable (${error instanceof Error ? error.message : String(error)})`;
		return fail({ kind: 'upstream', message });
	}
}

/**
 * Read the body of a sent request under its time limit, then stop the time
 * limit. A body that breaks off or that does not end in time is an
 * `upstream` failure.
 */
async function readBody<T>(ctx: ConnectorContext, sent: Sent, read: (response: Response) => Promise<T>): Promise<DpmaResult<T>> {
	try {
		return { ok: true, data: await read(sent.response) };
	} catch (error) {
		if (error instanceof ClientGoneError) throw error;
		throwIfClientGone(ctx.host);
		const message = sent.timedOut()
			? `DPMA did not finish the answer in ${sent.timeoutMs / 1000} seconds`
			: `DPMA broke off the answer (${error instanceof Error ? error.message : String(error)})`;
		return fail({ kind: 'upstream', message, status: sent.response.status });
	} finally {
		sent.release();
	}
}

/** Read the body as text. A body that is not OK becomes its failure. */
async function textOf(ctx: ConnectorContext, answer: Sent): Promise<DpmaResult<string>> {
	const body = await readBody(ctx, answer, (response) => response.text());
	if (!body.ok) return body;
	return answer.response.ok ? body : fail(await failureOf(ctx, answer.response, body.data));
}

/**
 * The failure of an answer that is not usable. A 429 is `rate_limited`
 * whatever the body says, so that a caller knows it can wait and try again.
 * Else it is the failure the body names, else the HTTP status.
 */
async function failureOf(ctx: ConnectorContext, response: Response, body: string): Promise<DpmaFailure> {
	const { status } = response;
	if (status === 429) {
		const retryAfterSeconds = parseRetryAfter(response.headers, ctx.host.now());
		const wait = retryAfterSeconds === undefined ? '' : ` Try again in ${retryAfterSeconds} seconds.`;
		return { kind: 'rate_limited', message: `DPMA refused the call: too many calls (HTTP 429).${wait}`, status, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) };
	}
	const named = await parseDpmaFailure(body);
	if (named) return { ...named, status };
	if (status === 401 || status === 403) return { kind: 'auth', message: `DPMA refused the login (HTTP ${status})`, status };
	if (status === 404) return { kind: 'not_available', message: 'DPMA has no data for this request (HTTP 404)', status };
	return { kind: 'upstream', message: `DPMA answered HTTP ${status}`, status };
}

/**
 * The version of the patent service. The cheapest authenticated call: a host
 * uses it to test a stored credential.
 */
export async function getDpmaVersion(ctx: ConnectorContext): Promise<DpmaResult<string>> {
	const answer = await dpmaGet(ctx, 'version', READ_TIMEOUT_MS);
	if (!answer.ok) return answer;
	const body = await textOf(ctx, answer);
	if (!body.ok) return body;
	const named = await parseDpmaFailure(body.data);
	if (named) return fail({ ...named, status: answer.response.status });
	const version = body.data.trim();
	if (version === '' || version.startsWith('<')) return fail({ kind: 'malformed', message: 'The DPMA version answer is not a version text', status: answer.response.status });
	return { ok: true, data: version };
}

/**
 * Run an expert search on patents and utility models.
 * @param query - a query in the expert syntax of DPMAregister, for example `INH=Siemens UND AT>=01.01.2020`.
 * A `limited` list is cut at the hit limit of the account (1000, or 100 for a test access).
 */
export async function searchDpmaRegister(ctx: ConnectorContext, query: string): Promise<DpmaResult<DpmaHitList>> {
	const trimmed = query.trim();
	if (trimmed === '') return fail({ kind: 'bad_input', message: 'The expert query is empty.' });
	const answer = await dpmaGet(ctx, `search/${encodeURIComponent(trimmed)}`, READ_TIMEOUT_MS);
	if (!answer.ok) return answer;
	const body = await textOf(ctx, answer);
	if (!body.ok) return body;
	const parsed = await parseDpmaHitList(body.data);
	return parsed.ok ? parsed : fail({ ...parsed.error, status: answer.response.status });
}

/**
 * Read the register record of one file.
 * @param leadingRegisteredNumber - the key of the file, from the `leadingRegisteredNumber` of a search hit.
 */
export async function getDpmaRegisterInfo(ctx: ConnectorContext, leadingRegisteredNumber: string): Promise<DpmaResult<DpmaRegisterRecord>> {
	const key = leadingRegisteredNumber.trim().toUpperCase();
	if (!LEADING_NUMBER.test(key)) return fail({ kind: 'bad_input', message: `"${leadingRegisteredNumber}" is not a leading file number of DPMAregister.` });
	const answer = await dpmaGet(ctx, `getRegisterInfo/${key}`, READ_TIMEOUT_MS);
	if (!answer.ok) return answer;
	const body = await textOf(ctx, answer);
	if (!body.ok) return body;
	const parsed = await parseDpmaRegisterRecord(body.data);
	return parsed.ok ? parsed : fail({ ...parsed.error, status: answer.response.status });
}

/**
 * Read the register record of the file that has this publication number.
 * The client runs one search (`PN=…`) and then fetches the file number of the
 * first hit as the register gives it. A file number such as `E247834666` or
 * `CN2019089592` is never searched again.
 * @param publicationNumber - for example `DE102019200907A1`, `EP4780303A1` or `WO2020001234A1`. Spaces do not count.
 */
export async function getDpmaRegisterInfoByPublicationNumber(ctx: ConnectorContext, publicationNumber: string): Promise<DpmaResult<DpmaRegisterRecord>> {
	const parts = parseDpmaPublicationNumber(publicationNumber);
	if (parts === undefined) return fail({ kind: 'bad_input', message: `"${publicationNumber}" is not a publication number.` });
	// The query is built from the checked parts only, so the input cannot add a query operator.
	const normalized = `${parts.country ?? ''}${parts.number}${parts.kind ?? ''}`;
	const search = await searchDpmaRegister(ctx, `PN=${normalized}`);
	if (!search.ok) return search;
	const leading = search.data.hits[0]?.leadingRegisteredNumber;
	if (leading === undefined) return fail({ kind: 'not_available', message: `DPMAregister has no file with the publication number ${normalized}.` });
	return getDpmaRegisterInfo(ctx, leading);
}

/**
 * Read the register record of a file number or of a publication number.
 * A file number (`100273629`, `E247834666`) is fetched directly. Any other
 * value goes through `getDpmaRegisterInfoByPublicationNumber`.
 */
export async function lookupDpmaRegisterRecord(ctx: ConnectorContext, patentNumber: string): Promise<DpmaResult<DpmaRegisterRecord>> {
	const value = patentNumber.trim();
	return isDpmaRegisteredNumber(value) ? getDpmaRegisterInfo(ctx, value.toUpperCase()) : getDpmaRegisterInfoByPublicationNumber(ctx, value);
}

// ── Binary answers: ZIP and PDF ─────────────────────────────────────────────

type Binary = 'zip' | 'pdf';

/** How many bytes the client reads to check the start of a binary body. */
const HEAD_BYTES = 1024;

/** The start of a body: a failure answer in XML, the expected file, or something else. */
function headKind(head: Uint8Array, expected: Binary): 'xml' | 'ok' | 'other' {
	let index = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
	while (index < head.length && /\s/.test(String.fromCharCode(head[index]!))) index++;
	if (head[index] === 0x3c) return 'xml';
	if (expected === 'zip') return head[0] === 0x50 && head[1] === 0x4b ? 'ok' : 'other';
	// A PDF reader looks for the header in the first 1024 bytes.
	return Buffer.from(head.subarray(0, HEAD_BYTES)).includes('%PDF') ? 'ok' : 'other';
}

/** The failure of a body that is not the expected file: the failure it names, else malformed. */
async function notBinary(bytes: Uint8Array, status: number, what: string, expected: Binary): Promise<DpmaFailure> {
	const named = await parseDpmaFailure(Buffer.from(bytes).toString('utf8'));
	return named ? { ...named, status } : { kind: 'malformed', message: `The DPMA ${what} is not a ${expected.toUpperCase()} file`, status };
}

/** The failure of a binary answer that is not HTTP OK. */
async function failedBinary(ctx: ConnectorContext, answer: Sent): Promise<{ readonly ok: false; readonly error: DpmaFailure }> {
	const body = await textOf(ctx, answer);
	return body.ok ? fail({ kind: 'upstream', message: `DPMA answered HTTP ${answer.response.status}`, status: answer.response.status }) : body;
}

/** Read a whole binary answer under the time limit and check it. */
async function bufferedBinary(ctx: ConnectorContext, answer: Answer, what: string, expected: Binary): Promise<DpmaResult<Uint8Array>> {
	if (!answer.ok) return answer;
	const { response } = answer;
	if (!response.ok) return failedBinary(ctx, answer);
	const read = await readBody(ctx, answer, async (body) => new Uint8Array(await body.arrayBuffer()));
	if (!read.ok) return read;
	const bytes = read.data;
	if (headKind(bytes.subarray(0, HEAD_BYTES), expected) === 'ok') return { ok: true, data: bytes };
	return fail(await notBinary(bytes, response.status, what, expected));
}

function concat(chunks: readonly Uint8Array[]): Uint8Array {
	const out = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
	let offset = 0;
	for (const chunk of chunks) {
		out.set(chunk, offset);
		offset += chunk.length;
	}
	return out;
}

/** The file name of a `Content-Disposition` header. A name that does not decode is kept as sent. */
function fileNameOf(disposition: string | null): string | undefined {
	const match = disposition ? /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition) : null;
	if (!match) return undefined;
	try {
		return decodeURIComponent(match[1]!);
	} catch {
		return match[1];
	}
}

/**
 * Check the start of a binary answer and give the body as a stream. The
 * client reads only the first bytes. A body that starts with XML is read to
 * its end, because it is a failure answer (the DPMA sends those with HTTP 200).
 */
async function streamedBinary(ctx: ConnectorContext, answer: Answer, what: string, expected: Binary): Promise<DpmaResult<DpmaDownload>> {
	if (!answer.ok) return answer;
	const { response } = answer;
	if (!response.ok) return failedBinary(ctx, answer);
	if (response.body === null) {
		answer.release();
		return fail({ kind: 'malformed', message: `The DPMA ${what} has no body`, status: response.status });
	}
	const reader = response.body.getReader();
	// The time limit covers the start of the body, and all of a failure answer.
	const head = await readBody(ctx, answer, async () => {
		const chunks: Uint8Array[] = [];
		let size = 0;
		let done = false;
		while (size < HEAD_BYTES && !done) {
			const chunk = await reader.read();
			done = chunk.done;
			if (chunk.value) {
				chunks.push(chunk.value);
				size += chunk.value.length;
			}
		}
		const start = concat(chunks);
		const kind = headKind(start, expected);
		if (kind === 'xml') {
			for (let chunk = done ? undefined : await reader.read(); chunk && !chunk.done; chunk = await reader.read()) chunks.push(chunk.value);
			return { kind, start: concat(chunks), done: true };
		}
		if (kind === 'other') await reader.cancel();
		return { kind, start, done };
	});
	if (!head.ok) {
		await reader.cancel().catch(() => undefined);
		return head;
	}
	const { kind, start, done } = head.data;
	if (kind === 'xml') return fail(await notBinary(start, response.status, what, expected));
	if (kind === 'other') return fail({ kind: 'malformed', message: `The DPMA ${what} is not a ${expected.toUpperCase()} file`, status: response.status });
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			if (start.length > 0) controller.enqueue(start);
			if (done) controller.close();
		},
		async pull(controller) {
			const chunk = await reader.read();
			if (chunk.done) controller.close();
			else controller.enqueue(chunk.value);
		},
		cancel(reason) {
			return reader.cancel(reason);
		},
	});
	const contentType = response.headers.get('content-type') ?? undefined;
	const contentLength = Number.parseInt(response.headers.get('content-length') ?? '', 10);
	const fileName = fileNameOf(response.headers.get('content-disposition'));
	const download: DpmaDownload = {
		stream,
		...(contentType ? { contentType } : {}),
		...(Number.isFinite(contentLength) ? { contentLength } : {}),
		...(fileName ? { fileName } : {}),
	};
	return { ok: true, data: download };
}

// ── Register extracts ───────────────────────────────────────────────────────

function extractPath(date: string, period: DpmaExtractPeriod): DpmaResult<string> {
	if (!ISO_DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return fail({ kind: 'bad_input', message: `"${date}" is not a date of the form YYYY-MM-DD.` });
	if (!isDpmaExtractPeriod(period)) return fail({ kind: 'bad_input', message: `"${String(period)}" is not a period of a register extract.` });
	return { ok: true, data: `getRegisterabzuege/${date}/${period}` };
}

/**
 * Download a register extract: a ZIP of the register records that changed in
 * one closed period.
 * @param date - the query date `YYYY-MM-DD`. The period ends one day before it. A date in the future is refused by the DPMA.
 */
export async function getDpmaRegisterExtract(ctx: ConnectorContext, date: string, period: DpmaExtractPeriod): Promise<DpmaResult<Uint8Array>> {
	const path = extractPath(date, period);
	if (!path.ok) return path;
	return bufferedBinary(ctx, await dpmaGet(ctx, path.data, EXTRACT_TIMEOUT_MS), 'register extract', 'zip');
}

/** `getDpmaRegisterExtract` as a stream, for an extract that should not be held in memory. */
export async function streamDpmaRegisterExtract(ctx: ConnectorContext, date: string, period: DpmaExtractPeriod): Promise<DpmaResult<DpmaDownload>> {
	const path = extractPath(date, period);
	if (!path.ok) return path;
	return streamedBinary(ctx, await dpmaGet(ctx, path.data, EXTRACT_TIMEOUT_MS), 'register extract', 'zip');
}

// ── Weekly downloads ────────────────────────────────────────────────────────

function weeklyPath(product: DpmaWeeklyProduct, year: number, week: number): DpmaResult<string> {
	if (!Object.hasOwn(DPMA_WEEKLY_PRODUCTS, product)) return fail({ kind: 'bad_input', message: `"${String(product)}" is not a weekly download of the patent service.` });
	const publicationWeek = formatDpmaPublicationWeek(year, week);
	if (publicationWeek === undefined) return fail({ kind: 'bad_input', message: `${year}/${week} is not a publication week (year 1 to 9999, week 1 to 53).` });
	return { ok: true, data: `${DPMA_WEEKLY_PRODUCTS[product]}/${publicationWeek}` };
}

/**
 * Download one weekly package of the patent service: a ZIP of the documents
 * or data published in one week. The DPMA publishes patents and utility
 * models on Thursdays.
 */
export async function getDpmaWeeklyDownload(ctx: ConnectorContext, product: DpmaWeeklyProduct, year: number, week: number): Promise<DpmaResult<Uint8Array>> {
	const path = weeklyPath(product, year, week);
	if (!path.ok) return path;
	return bufferedBinary(ctx, await dpmaGet(ctx, path.data, EXTRACT_TIMEOUT_MS), 'weekly download', 'zip');
}

/** `getDpmaWeeklyDownload` as a stream. A PDF package can be some gigabytes. */
export async function streamDpmaWeeklyDownload(ctx: ConnectorContext, product: DpmaWeeklyProduct, year: number, week: number): Promise<DpmaResult<DpmaDownload>> {
	const path = weeklyPath(product, year, week);
	if (!path.ok) return path;
	return streamedBinary(ctx, await dpmaGet(ctx, path.data, EXTRACT_TIMEOUT_MS), 'weekly download', 'zip');
}

// ── One publication ─────────────────────────────────────────────────────────

function documentPath(operation: string, documentId: string): DpmaResult<string> {
	const id = documentId.replace(/\s+/g, '').toUpperCase();
	if (!DOCUMENT_ID.test(id)) return fail({ kind: 'bad_input', message: `"${documentId}" is not a document id such as DE102023000001A1.` });
	return { ok: true, data: `${operation}/${id}` };
}

/**
 * Download one publication (for example an A1, B4 or U1 document) as the PDF
 * of the DPMA.
 * @param documentId - for example `DE102023000001A1`. Spaces do not count.
 */
export async function getDpmaPublicationPdf(ctx: ConnectorContext, documentId: string): Promise<DpmaResult<Uint8Array>> {
	const path = documentPath('getPatentpublikation_PDF', documentId);
	if (!path.ok) return path;
	return bufferedBinary(ctx, await dpmaGet(ctx, path.data, DOCUMENT_TIMEOUT_MS), 'publication', 'pdf');
}

/**
 * Download one publication as a PDF with a text layer ("recherchierbarer
 * Volltext").
 * @param documentId - for example `DE102023000001A1`. Spaces do not count.
 */
export async function getDpmaSearchableFullText(ctx: ConnectorContext, documentId: string): Promise<DpmaResult<Uint8Array>> {
	const path = documentPath('getRecherchierbarerVolltext', documentId);
	if (!path.ok) return path;
	return bufferedBinary(ctx, await dpmaGet(ctx, path.data, DOCUMENT_TIMEOUT_MS), 'searchable full text', 'pdf');
}
