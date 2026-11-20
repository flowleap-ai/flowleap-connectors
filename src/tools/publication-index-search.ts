/*---------------------------------------------------------------------------------------------
 *  search_patents provider=index (ADR 0026, spec #618).
 *
 *  The discovery layer: FlowLeap's publication index, a hosted edition of every
 *  publication worldwide (number, dates, kind, English title and abstract,
 *  classification, applicants, inventors, simple family), made from Google
 *  Patents Public Datasets each quarter. The host reads it through its
 *  `publicationIndex` capability; this module owns the tool contract:
 *
 *   - the filters (cpc prefix, applicant, inventor, office, kind, from/to) and
 *     the sort (relevance | date), checked at the input;
 *   - the paging: the EPO arm's `range` "start-end", max 100 per page;
 *   - the answer: the EPO arm's item shape (docId, title, abstract, applicants,
 *     publicationDate, documentReference) plus additive index fields, `total`,
 *     `returned`, `source: "publication_index"`, `asOf` and the CC BY
 *     attribution on every answer.
 *
 *  No office call: no Patent-Data Key, no live data budget, no office quota.
 *  A host without the capability answers `503 publication_index_not_configured`.
 *--------------------------------------------------------------------------------------------*/

import { z } from 'zod';
import { ErrorCodes } from '../contract/error-codes.js';
import { PublicationIndexNotConfiguredError, UpstreamUnavailableError } from '../errors.js';
import type { PublicationIndexItem, PublicationIndexQuery } from '../host.js';
import type { ToolContext } from './definition.js';
import { withDocumentReference } from './document-reference.js';
import { ToolError } from './shared.js';

/** The source of every publication-index answer (ADR 0026 decision 2: CC BY attribution). */
export const PUBLICATION_INDEX_SOURCE = 'publication_index';

/** The attribution every answer from the publication index carries (CC BY 4.0). */
export const PUBLICATION_INDEX_ATTRIBUTION = Object.freeze({
	source: 'Google Patents Public Datasets',
	provider: 'IFI CLAIMS Patent Services and Google',
	license: 'CC BY 4.0',
	licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
	text: 'Contains data from Google Patents Public Datasets (IFI CLAIMS Patent Services and Google), licensed under CC BY 4.0.',
});

/** The attribution of an index answer: the edition record's own text when the host has one, else the default. */
export function publicationIndexAttribution(text?: string | null) {
	return text ? { ...PUBLICATION_INDEX_ATTRIBUTION, text } : PUBLICATION_INDEX_ATTRIBUTION;
}

export const INDEX_SORTS = ['relevance', 'date'] as const;
export type IndexSort = (typeof INDEX_SORTS)[number];

/** Max rows on one page, as the EPO arm. */
const MAX_PAGE = 100;

/** "YYYY-MM-DD" or "YYYYMMDD". */
const DATE_FORM = /^(\d{4})-?(\d{2})-?(\d{2})$/;

/** One value or a list, as a list. */
const oneOrMany = (item: z.ZodString) => z.union([item, z.array(item).min(1).max(20)]);

const dateInput = z
	.string()
	.regex(DATE_FORM, 'a date is YYYY-MM-DD or YYYYMMDD');

/**
 * The index filters, spread into the search_patents input. Each says `index only`:
 * the other providers take their filters in the query (CQL, Lucene).
 */
export const publicationIndexFilters = {
	cpc: oneOrMany(z.string().min(1).max(32))
		.optional()
		.describe('index only: CPC subclass ("H01M"), main group ("H01M10") or full symbol ("H01M10/0525"), or a list (any of them). Spaces are ignored.'),
	applicant: z
		.string()
		.min(2)
		.max(200)
		.optional()
		.describe('index only: words of the applicant name (harmonized), any case, e.g. "siemens" or "toyota motor"'),
	inventor: z.string().min(2).max(200).optional().describe('index only: words of an inventor name, any case'),
	office: oneOrMany(z.string().regex(/^[A-Za-z]{2}$/, 'an office is a two-letter country code'))
		.optional()
		.describe('index only: publication office (country code), or a list, e.g. "EP" or ["US","CN"]'),
	kind: oneOrMany(z.string().regex(/^[A-Za-z]\d?$/, 'a kind is a letter, optionally with a digit, e.g. "B" or "A1"'))
		.optional()
		.describe('index only: kind-code prefix, or a list — "B" grants (B1, B2), "A" applications (A1, A2, …), or an exact kind like "A1"'),
	from: dateInput.optional().describe('index only: publication date from, inclusive (YYYY-MM-DD)'),
	to: dateInput.optional().describe('index only: publication date to, inclusive (YYYY-MM-DD)'),
};

/** The index part of the search_patents input, as the handler reads it. */
interface IndexSearchInput {
	query: string;
	range: string;
	sort?: string;
	cpc?: string | string[];
	applicant?: string;
	inventor?: string;
	office?: string | string[];
	kind?: string | string[];
	from?: string;
	to?: string;
}

function asList(value: string | string[] | undefined): string[] | undefined {
	if (value === undefined) return undefined;
	return Array.isArray(value) ? value : [value];
}

function dateNumber(value: string | undefined): number | undefined {
	if (value === undefined) return undefined;
	const match = DATE_FORM.exec(value);
	return match ? Number(`${match[1]}${match[2]}${match[3]}`) : undefined;
}

function invalid(parameter: string, value: unknown, message: string): ToolError {
	return new ToolError(422, ErrorCodes.INVALID_INPUT, message, { parameter, value });
}

/** The words query, or null for "filters only" (`*`). */
function wordsOf(query: string): string | null {
	const trimmed = query.trim();
	return trimmed === '*' ? null : trimmed;
}

/** Build the capability query from the tool input; refuse a page the EPO arm would refuse. */
export function toPublicationIndexQuery(input: IndexSearchInput): PublicationIndexQuery {
	const [begin, end] = input.range.split('-').map(Number);
	if (!(begin >= 1) || end < begin || end - begin + 1 > MAX_PAGE) {
		throw invalid('range', input.range, `range is "start-end" with start ≥ 1 and at most ${MAX_PAGE} results`);
	}
	const from = dateNumber(input.from);
	const to = dateNumber(input.to);
	if (from !== undefined && to !== undefined && from > to) {
		throw invalid('from', input.from, 'from is after to');
	}
	const words = wordsOf(input.query);
	const cpc = asList(input.cpc)?.map((code) => code.replace(/\s+/g, '').toUpperCase());
	const office = asList(input.office)?.map((code) => code.toUpperCase());
	const kind = asList(input.kind)?.map((code) => code.toUpperCase());
	if (words === null && !cpc && !input.applicant && !input.inventor) {
		throw invalid('query', input.query, 'a "*" query needs one of the filters cpc, applicant or inventor');
	}
	return {
		words,
		...(cpc ? { cpc } : {}),
		...(input.applicant ? { applicant: input.applicant.trim() } : {}),
		...(input.inventor ? { inventor: input.inventor.trim() } : {}),
		...(office ? { office } : {}),
		...(kind ? { kind } : {}),
		...(from !== undefined ? { from } : {}),
		...(to !== undefined ? { to } : {}),
		sort: (input.sort as IndexSort | undefined) ?? 'relevance',
		offset: begin - 1,
		limit: end - begin + 1,
	};
}

/** One hit in the EPO arm's item shape, plus the index's own additive fields. */
function toItem(item: PublicationIndexItem) {
	return withDocumentReference({
		docId: item.docId,
		title: item.title,
		abstract: item.abstract,
		applicants: item.applicants,
		publicationDate: item.publicationDate,
		inventors: item.inventors,
		country: item.country,
		kind: item.kind,
		familyId: item.familyId,
		cpc: item.cpc,
		applicationNumber: item.applicationNumber,
		filingDate: item.filingDate,
		priorityDate: item.priorityDate,
		// Story 19: say so when there is no English abstract, so the agent reads the live document.
		...(item.abstract === null ? { abstractUnavailable: 'no_english_abstract' as const } : {}),
	});
}

/** The handler of search_patents provider=index. */
export async function searchPublicationIndex(input: IndexSearchInput, ctx: ToolContext): Promise<unknown> {
	const index = ctx.connectors.host.publicationIndex;
	if (!index) {
		throw new ToolError(503, ErrorCodes.publication_index_not_configured, new PublicationIndexNotConfiguredError().message);
	}
	const query = toPublicationIndexQuery(input);
	let page;
	try {
		page = await index.search(query);
	} catch (error) {
		if (error instanceof PublicationIndexNotConfiguredError) {
			throw new ToolError(503, ErrorCodes.publication_index_not_configured, error.message);
		}
		if (error instanceof UpstreamUnavailableError) {
			throw new ToolError(503, ErrorCodes.upstream_unavailable, error.message, {
				service: error.service,
				...(error.retryAfter !== undefined ? { retry_after: error.retryAfter } : {}),
			});
		}
		throw error;
	}
	const begin = query.offset + 1;
	return {
		query: input.query,
		total: page.total,
		...(page.totalIsLowerBound ? { totalIsLowerBound: true } : {}),
		returned: page.items.length,
		range: { begin, end: query.offset + page.items.length },
		sort: query.sort,
		docs: page.items.map(toItem),
		source: PUBLICATION_INDEX_SOURCE,
		asOf: page.asOf,
		attribution: publicationIndexAttribution(page.attribution),
	};
}
