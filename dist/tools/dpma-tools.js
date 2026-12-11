/*---------------------------------------------------------------------------------------------
 *  The DPMA tools: read the German patent and utility model register through
 *  DPMAconnectPlus.
 *
 *  These tools are NOT in `officeTools()`. A DPMAconnectPlus access belongs to
 *  one firm, and the agent reads DPMA only through the MCP door of the firm
 *  app. So only that door registers `dpmaTools()`; the backend and the agent
 *  service register `officeTools()` and never see a DPMA tool.
 *
 *  There is no tool for the publication PDF, the full text, the weekly
 *  packages or the register extracts. The mirror worker of the firm app calls
 *  the client for those (`createConnectors(host).dpma`).
 *
 *  Each failure of the client becomes a ToolError in the style of the other
 *  tools (`throwDpmaFailure`). An answer is cut to a page as the answer-size
 *  rules ask (./answer-size.ts): the hits of a search, the events of a record.
 *--------------------------------------------------------------------------------------------*/
import { z } from 'zod';
import { ErrorCodes } from '../contract/error-codes.js';
import { DPMA_BOOLEAN_OPERATORS, DPMA_COMPARISON_OPERATORS, DPMA_PATENT_FIELDS, validateDpmaPatentQuery } from '../dpma/query.js';
import { ANSWER_MAX_LIMIT } from './answer-size.js';
import { lenientNumber } from './lenient-input.js';
import { tool, ToolError } from './shared.js';
/** The hits of one page of `search_dpma_register` when the caller names no limit. */
export const DPMA_SEARCH_DEFAULT_LIMIT = 25;
/** The events of one page of `get_dpma_register_record` when the caller names no limit. */
export const DPMA_EVENTS_DEFAULT_LIMIT = 20;
/** A failure of the DPMA client as the error of a tool. */
function throwDpmaFailure(error) {
    const wait = error.retryAfterSeconds === undefined ? {} : { retry_after: error.retryAfterSeconds };
    switch (error.kind) {
        case 'not_configured':
        case 'keys_required':
            throw new ToolError(400, ErrorCodes.data_keys_required, `${error.message} Add the DPMAconnectPlus user name and password of the firm in the firm app.`, { provider: 'dpma' });
        case 'auth':
            throw new ToolError(400, ErrorCodes.patent_provider_key_invalid, `The DPMA refused the DPMAconnectPlus user name and password: ${error.message}`, { provider: 'dpma' });
        case 'bad_input':
        case 'query':
            throw new ToolError(422, ErrorCodes.INVALID_INPUT, error.message, { provider: 'dpma' });
        case 'not_available':
            throw new ToolError(404, ErrorCodes.NOT_FOUND, error.message, { provider: 'dpma' });
        case 'rate_limited':
            throw new ToolError(429, ErrorCodes.rate_limit_exceeded, error.message, { service: 'dpma', ...wait });
        case 'upstream':
            // A 4xx that the DPMA does not name is not transient. Everything else (a 5xx, no answer, a time limit) is.
            if (error.status !== undefined && error.status >= 400 && error.status < 500) {
                throw new ToolError(502, ErrorCodes.upstream_error, error.message, { service: 'dpma', status: error.status });
            }
            throw new ToolError(503, ErrorCodes.upstream_unavailable, error.message, { service: 'dpma', ...wait });
        case 'malformed':
            throw new ToolError(502, ErrorCodes.upstream_error, error.message, { service: 'dpma' });
    }
}
function dataOf(result) {
    if (!result.ok)
        throwDpmaFailure(result.error);
    return result.data;
}
const pageLimit = (defaultLimit, what) => lenientNumber(z.number().int().min(1).max(ANSWER_MAX_LIMIT).default(defaultLimit).describe(`The most ${what} in the answer (1 to ${ANSWER_MAX_LIMIT}).`));
const pageOffset = (what) => lenientNumber(z.number().int().min(0).default(0).describe(`The first ${what} of the page (0 = the first).`));
const searchDpmaRegister = tool({
    name: 'search_dpma_register',
    description: 'Search the German register of patents and utility models (DPMAregister) with an expert query, for example ' +
        "'TI=Elektrofahrzeug UND INH=Siemens' or 'IC=H01M? UND AT>=01.01.2020'. The query is checked before the call: an " +
        'unknown field code or a syntax error is refused with the reason. get_dpma_search_syntax gives the field codes. ' +
        'The answer holds one page of hits (default 25) with hitsTotal, the DPMA counters, and nextOffset when more hits are left. ' +
        'Use the leadingRegisteredNumber of a hit with get_dpma_register_record. The DPMA cuts a list at the hit limit of the ' +
        'account (10000): limited=true then means a narrower query is needed.',
    access: 'dpma',
    input: z.object({
        query: z.string().min(1).describe("An expert query of DPMAregister, for example 'TI=Elektrofahrzeug UND INH=Siemens'."),
        limit: pageLimit(DPMA_SEARCH_DEFAULT_LIMIT, 'hits'),
        offset: pageOffset('hit'),
    }),
    handler: async ({ query, limit, offset }, ctx) => {
        const checked = validateDpmaPatentQuery(query);
        if (!checked.ok)
            throwDpmaFailure(checked.error);
        const { hits, ...list } = dataOf(await ctx.connectors.dpma.searchRegister(query));
        const page = hits.slice(offset, offset + limit);
        const next = offset + page.length;
        const truncated = next < hits.length;
        const hints = [
            ...(truncated ? [`Hits ${offset + 1} to ${next} of ${hits.length}. Call again with offset=${next} for the next page.`] : []),
            ...(list.limited ? ['The DPMA cut the list at the hit limit of the account. Use a narrower query, for example with IC= or AT>=.'] : []),
        ];
        return {
            query: query.trim(),
            ...list,
            hitsTotal: hits.length,
            hitsReturned: page.length,
            offset,
            truncated,
            ...(truncated ? { nextOffset: next } : {}),
            hits: page,
            ...(hints.length > 0 ? { hint: hints.join(' ') } : {}),
        };
    },
});
const getDpmaRegisterRecord = tool({
    name: 'get_dpma_register_record',
    description: 'Read the register record of one German patent or utility model file from DPMAregister: status, parties, ' +
        'classifications, priorities, publications, citations, related documents, the next fee and its due date (dueDate, ' +
        'dueDateFee), and the procedural events. Give a file number (100273629, E247834666 for an EP file, the ' +
        'leadingRegisteredNumber of a search hit) or a publication number (DE10027360A1, EP4780303A1, WO 2020/001234 A1). A ' +
        'publication number costs one search first, and the record must have that publication. The events come as one page ' +
        '(default 20) with eventsTotal and eventsNextOffset; the rest of the record is whole.',
    access: 'dpma',
    input: z.object({
        number: z.string().min(1).describe('A file number of DPMAregister or a publication number.'),
        events_limit: pageLimit(DPMA_EVENTS_DEFAULT_LIMIT, 'events'),
        events_offset: pageOffset('event'),
    }),
    handler: async ({ number, events_limit: limit, events_offset: offset }, ctx) => {
        const { events, ...record } = dataOf(await ctx.connectors.dpma.lookupRegisterRecord(number));
        const page = events.slice(offset, offset + limit);
        const next = offset + page.length;
        const truncated = next < events.length;
        return {
            ...record,
            eventsTotal: events.length,
            eventsReturned: page.length,
            eventsOffset: offset,
            ...(truncated ? { eventsNextOffset: next } : {}),
            events: page,
            ...(truncated ? { hint: `Events ${offset + 1} to ${next} of ${events.length}. Call again with events_offset=${next} for the next page.` } : {}),
        };
    },
});
export const DPMA_CONNECTOR_HELP = {
    provider: 'dpma',
    language: 'DPMAregister Expert Query (DPMAconnectPlus)',
    summary: 'Expert query syntax and limits for German patents and utility models in DPMAregister. ' +
        'Queries are validated locally before sending any request.',
    fields: Object.values(DPMA_PATENT_FIELDS),
    booleanOperators: [...DPMA_BOOLEAN_OPERATORS],
    comparisonOperators: [...DPMA_COMPARISON_OPERATORS],
    rules: [
        'A query has at least one FIELD=value pattern. Field codes are upper case.',
        'Operators are AND, OR, NOT or UND, ODER, NICHT, in any case. A query does not start or end with an operator.',
        'Put a value with spaces in double quotes: INH="Siemens AG".',
        'A date is dd.mm.yyyy. Compare a date field with =, >=, <=, > or <.',
        '? at the end of a value is a wildcard: IC=H02K?.',
        'Round brackets group terms. Curly brackets join an event type and its date: {VST=pub-offenlegungschrift UND VSTT=05.01.2011}.',
    ],
    limits: [
        'DPMA cuts search results at the account hit limit (10,000): limited=true means you must narrow the query (for example with IC= or AT>=).',
        `Pagination: search_dpma_register returns 1 to ${ANSWER_MAX_LIMIT} hits per call (default 25); get_dpma_register_record returns 1 to ${ANSWER_MAX_LIMIT} events per call (default 20).`,
        'Looking up a record by publication number costs one search first, and the record must contain that publication.',
        'No PDF, full text, weekly download or letter retrieval via MCP tools: register metadata and events only.',
        'Requires firm DPMAconnectPlus credentials (dpma); HTTP 429 returns rate_limit_exceeded with retry_after.',
    ],
    examples: [
        'TI=Elektrofahrzeug',
        'TI=Elektrofahrzeug UND INH=Siemens',
        '(TI=Motor ODER TI=Antrieb) UND IC=H02K?',
        'INH="Siemens AG" UND AT>=01.01.2024',
        '{VST=pub-offenlegungschrift UND VSTT=05.01.2011}',
        'SART=Patent UND PET=09.09.2010 UND IC=G01N?',
    ],
};
const getDpmaSearchSyntax = tool({
    name: 'get_dpma_search_syntax',
    description: 'Help reference for DPMAregister (patents and utility models): field codes with names and input types ' +
        '(text or date dd.mm.yyyy), Boolean operators in English and German, comparisons, limits (hit cap, pagination, ' +
        'rate limit), and examples. No DPMA call. Read it before search_dpma_register.',
    access: 'none',
    input: z.object({}),
    handler: async (_input, _ctx) => DPMA_CONNECTOR_HELP,
});
/**
 * The DPMA tools, in catalog order. Register them only in the door that holds
 * the DPMAconnectPlus access of the firm; they are not in `officeTools()`.
 */
export function dpmaTools() {
    return [searchDpmaRegister, getDpmaRegisterRecord, getDpmaSearchSyntax];
}
//# sourceMappingURL=dpma-tools.js.map