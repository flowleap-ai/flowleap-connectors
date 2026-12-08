/*---------------------------------------------------------------------------------------------
 *  examiner_baseline — the Examiner Baseline as one tool (#548, PRD 0019 F1b,
 *  agent-v2 ADR 0010 decision 2; in the package since #180).
 *
 *  Walks the INPADOC family of a publication (`get_family`), reads the
 *  `references-cited` block of every publication of every member
 *  (`get_bibliography`), adds the USPTO enriched office-action citations for
 *  granted US members (`get_us_grant` resolves the application number,
 *  `search_office_action_citations` reads the rows, size 1000), and returns one
 *  matrix: cited document × office.
 *
 *  A port of flowleap-cli `src/commands/examiner_baseline.rs` (cli#127). The JSON
 *  shape is that verb's `--json` output, field for field: the Find Better skill
 *  and the report writer read it. Add fields, never rename.
 *
 *  Verified-Data Contract: no model is called. Every category, claim list and
 *  count comes from a provider response, computed here, never by the agent. A
 *  member whose office returned no citation record is a gap row, never "nothing
 *  cited".
 *
 *  Every read is free on the host's own keys (EPO OPS, USPTO ODP, OpenAlex), so
 *  every host runs the tool. Split so the logic is testable without a provider:
 *  `collectBaseline` does the I/O through the sibling office tools' own
 *  handlers (in process, over the same ToolContext: the same caches and error
 *  mapping, never an HTTP self-call) and keeps every raw answer;
 *  `assembleBaseline` is pure.
 *
 *  Time budget: a large family (the CRISPR family has 391 members) needs about
 *  a thousand reads, far more than an MCP client waits for. The walk reads up
 *  to MEMBER_CONCURRENCY members at once, the requested member first, and
 *  starts no new member after EXAMINER_BASELINE_BUDGET_MS. Every member it did
 *  not reach is a `not_walked` gap row, and `coverage` says the Baseline is
 *  partial. An office rate limit (429) stops every read at once — the House
 *  keys are shared — and the Baseline comes back partial with
 *  `reason: upstream_rate_limit`. A refusal of the House keys' shared quota
 *  (503 with `shared_quota`) and a spent live data budget stop every read the
 *  same way (`reason: shared_quota`, `reason: data_budget`). A read still in
 *  flight EXAMINER_BASELINE_GRACE_MS after the budget is abandoned, and its
 *  member is `not_walked`. A partial Baseline is never cached. The USPTO
 *  enriched citations are read for EXAMINER_BASELINE_US_ENRICHED_CAP US grants
 *  per call; the rest are `capped` gap rows.
 *
 *  Shared keys (ADR 0026): on a host that budgets its keys per user
 *  (`ConnectorHost.liveDataBudget`), one call spends at most its share of the
 *  user's daily budget per office — see `callShare`. Cached reads are free, so
 *  a second call continues the walk.
 *
 *  Answer size: the answer holds the first `limit` matrix rows, the first
 *  `members_limit` members and the first `gaps_limit` gap rows, each with its
 *  total, and `gapSummary` counts every gap. The cache keeps the whole lists.
 *--------------------------------------------------------------------------------------------*/
import { z } from 'zod';
import { lenientNumber } from './lenient-input.js';
import { getCacheKey } from '../cache-key.js';
import { recordCacheRead } from '../cache-visibility.js';
import { ErrorCodes } from '../contract/error-codes.js';
import { LiveDataBudgetExhaustedError, RateLimitError, UpstreamUnavailableError } from '../errors.js';
import { NPL_RESOLVE_SHAPE_VERSION, SKIPPED, resolveNplReferences, } from '../npl-resolve/index.js';
import { OpsDeadlineExceededError } from '../ops/deadline.js';
import { OPS_RESPONSE_SHAPE_VERSION } from '../ops/types.js';
import { ToolError, flexibleId, tool } from './shared.js';
/** The largest page `search_office_action_citations` serves. */
const ENRICHED_PAGE_SIZE = 1000;
const SOURCE_OPS = 'ops_biblio';
const SOURCE_ENRICHED = 'uspto_enriched';
/**
 * Version of the Baseline response shape, in the cache key. Bump it in the same
 * commit as any change to what `assembleBaseline` returns, or a warm entry keeps
 * serving the old shape for the full TTL (the #433 lesson). The key also carries
 * OPS_RESPONSE_SHAPE_VERSION, so an OPS shape bump cold-starts this tool too.
 */
export const EXAMINER_BASELINE_SHAPE_VERSION = 5;
/**
 * How long the walk may start new reads, in ms. A read already started may
 * finish for EXAMINER_BASELINE_GRACE_MS more; then it is abandoned. 20 s plus
 * the grace stays inside the flowleap CLI's default 30 s timeout and the usual
 * MCP client wait.
 */
export const EXAMINER_BASELINE_BUDGET_MS = 20_000;
/**
 * The hard deadline: how long after the budget a read in flight may still
 * answer, in ms. After it the read is abandoned (its member is `not_walked`)
 * and the call answers. Measured before this limit: a 20 s budget answered in
 * 24.6 s on the CRISPR family, and a slow office could hold it much longer.
 * The abandoned read still runs to its own client deadline in the background
 * and fills the cache; it can still spend one budget call.
 */
export const EXAMINER_BASELINE_GRACE_MS = 3_000;
/**
 * One call spends at most this fraction of the daily live data budget of an
 * office (ADR 0026: 300 calls, so 100), see `callShare`.
 */
export const EXAMINER_BASELINE_BUDGET_DIVISOR = 3;
/**
 * Matrix rows returned by default. The full matrix of a large family is
 * megabytes (the CRISPR family: 5,126 rows, 3.5 MB), far more than a chat
 * context takes; rows come examiner-cited first, so the first rows are the
 * ones that matter.
 */
export const EXAMINER_BASELINE_DEFAULT_LIMIT = 50;
export const EXAMINER_BASELINE_MAX_LIMIT = 1000;
/**
 * Members and gap rows returned by default. The CRISPR family answered 107 KB
 * of `membersWalked[]` and 41 KB of `gaps[]`; the totals and `gapSummary` say
 * what the short lists leave out.
 */
export const EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT = 25;
export const EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT = 25;
/** NPL lookups run only when at least this much of the budget is left. */
const NPL_MIN_REMAINING_MS = 5_000;
/** Members read at the same time. The office clients' own throttles still pace every read. */
const MEMBER_CONCURRENCY = 4;
/**
 * US grants per call whose USPTO enriched citations are read (two ODP reads
 * each: the grant, then the citations). ODP allows 60 reads a minute per key,
 * and the House key is shared by every user: the 90 US grants of the CRISPR
 * family tripped the ODP backoff for everyone (2026-11-21). The requested
 * member is walked first, so its grant is always inside the cap.
 */
export const EXAMINER_BASELINE_US_ENRICHED_CAP = 10;
/** Same window as the citation reads it is built from (24h). */
const BASELINE_TTL = 60 * 60 * 24;
/**
 * Statuses a human must act on: sign-in (401/403), the subscription gate (402),
 * a retired endpoint (410). They stop the walk with the facade's usual error
 * shape instead of becoming a gap row. A 429 is not one of them: inside the
 * walk it can only be an office's rate limit or the live data budget
 * (FlowLeap's own limits apply to the outer call), so it ends the reads and
 * the Baseline comes back partial.
 */
const STOP_STATUSES = new Set([401, 402, 403, 410]);
/**
 * Keep a failed read as data, so it becomes a gap row instead of ending the
 * call: a per-document failure (not found, invalid number), an office-side 5xx
 * or timeout, an office rate limit, a spent live data budget. `stopOf` says
 * which of them also stop the walk. Everything else rethrows unchanged: the
 * typed key errors (400 data_keys_required, patent_provider_key_invalid) and
 * any status in STOP_STATUSES, so the route answers them with its usual
 * envelope.
 */
function softFailure(error) {
    if (error instanceof LiveDataBudgetExhaustedError) {
        return { status: 429, code: error.code, message: error.message };
    }
    if (error instanceof RateLimitError) {
        return { status: 429, code: 'RATE_LIMITED', message: error.message };
    }
    if (error instanceof ToolError && !STOP_STATUSES.has(error.status)) {
        return { status: error.status, code: error.code, message: error.message };
    }
    if (error instanceof UpstreamUnavailableError) {
        return { status: error.statusCode, code: 'upstream_unavailable', message: error.message };
    }
    throw error;
}
function seconds(value) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.ceil(value) : undefined;
}
/**
 * The stop a failed read asks for, or undefined when only that read failed.
 * The keys may be shared, so each of these is true for every member:
 *  - a spent live data budget (the typed error, re-raised by the read tools);
 *  - a refusal of the House keys' shared quota: 503 `upstream_unavailable`
 *    with the structured `shared_quota` field (#617), never the message text;
 *  - an office rate limit (429).
 */
function stopOf(error) {
    if (error instanceof LiveDataBudgetExhaustedError) {
        return { reason: 'data_budget', budget: error };
    }
    if (error instanceof OpsDeadlineExceededError && error.sharedQuota) {
        return { reason: 'shared_quota', retryAfterSeconds: seconds(error.retryAfter) };
    }
    if (error instanceof ToolError) {
        const details = asRecord(error.details);
        if (error.status === 503 && error.code === ErrorCodes.upstream_unavailable && details?.shared_quota) {
            return { reason: 'shared_quota', retryAfterSeconds: seconds(details.retry_after) };
        }
        if (error.status === 429) {
            return { reason: 'upstream_rate_limit', retryAfterSeconds: seconds(details?.retry_after) };
        }
    }
    if (error instanceof RateLimitError) {
        return { reason: 'upstream_rate_limit', retryAfterSeconds: seconds(error.retryAfter) };
    }
    return undefined;
}
/** The office whose key (and budget) a sibling tool spends. */
const OFFICE_OF_TOOL = {
    get_family: 'epo',
    get_bibliography: 'epo',
    get_us_grant: 'uspto',
    search_office_action_citations: 'uspto',
};
const OFFICE_LABELS = { epo: 'EPO OPS', uspto: 'USPTO ODP' };
/**
 * The budgeted reads one call may make on an office: a third of the daily
 * budget (EXAMINER_BASELINE_BUDGET_DIVISOR), and never more than half of what
 * was left when the call started. So one large family cannot spend the user's
 * day (300 a day: at most 100 per call), and a call never takes a low budget
 * to zero by itself. At least 1, so a read is tried and a spent budget answers
 * its own typed error.
 */
export function callShare(budget) {
    return Math.max(1, Math.min(Math.floor(budget.cap / EXAMINER_BASELINE_BUDGET_DIVISOR), Math.ceil(budget.remaining / 2)));
}
/** The requested member first, so the document the user asked about is always walked. */
function walkOrder(members, publication) {
    const index = members.findIndex((m) => m.representative === publication || m.publications.includes(publication));
    return index <= 0 ? members : [members[index], ...members.slice(0, index), ...members.slice(index + 1)];
}
/** Thrown inside a member when no further read may start: the member counts as not walked. */
const OUT_OF_TIME = Symbol('out of time');
/**
 * The I/O half of the tool. The family read is the walk itself: its failure
 * fails the call. Members are read MEMBER_CONCURRENCY at a time; no new read
 * starts after `budgetMs` (the clock is the host's), and a read still in
 * flight `graceMs` later is abandoned.
 */
export async function collectBaseline(publication, run, ctx, budgetMs = EXAMINER_BASELINE_BUDGET_MS, graceMs = EXAMINER_BASELINE_GRACE_MS) {
    const { host } = ctx.connectors;
    const now = () => host.now();
    const deadline = now() + budgetMs;
    // What the workers share. An object, so a write inside a closure is seen by the type checker.
    const walk = { failed: false, pastHardDeadline: false };
    // The hard deadline: one timer for the whole walk. A read that loses the race is abandoned.
    let hardTimer;
    const hardDeadline = new Promise((resolve) => {
        hardTimer = setTimeout(() => {
            walk.pastHardDeadline = true;
            resolve(OUT_OF_TIME);
        }, budgetMs + graceMs);
    });
    const bounded = async (work) => {
        const first = await Promise.race([work, hardDeadline]);
        if (first === OUT_OF_TIME) {
            throw OUT_OF_TIME;
        }
        return first;
    };
    // The live data budget per office as it was when the call started. A host without the capability budgets nothing.
    const budgetAtStart = new Map();
    /** Undefined while this call is inside its share of the office's budget; else what to tell the user. */
    const shareSpent = (office) => {
        const state = host.liveDataBudget?.(office);
        if (!state) {
            return undefined;
        }
        let start = budgetAtStart.get(office);
        if (!start) {
            start = { remaining: state.remaining, cap: state.cap };
            budgetAtStart.set(office, start);
        }
        const spentByCall = Math.max(0, start.remaining - state.remaining);
        if (spentByCall < callShare(start)) {
            return undefined;
        }
        const resetsAt = state.resetsAt.toISOString();
        return {
            office,
            state: 'call_share',
            spentByCall,
            remaining: state.remaining,
            cap: state.cap,
            resetsAt,
            message: `This call spent its share of today's shared patent-data budget for ${OFFICE_LABELS[office]}: ` +
                `${spentByCall} live calls (${state.remaining} of ${state.cap} are left; the budget resets at ${resetsAt}). ` +
                'Call again to read more members: the reads already made are cached. ' +
                `The user's own free ${OFFICE_LABELS[office]} key lifts the limit.`,
        };
    };
    try {
        // Record both budgets before the first read, so the family read counts in the share.
        shareSpent('epo');
        shareSpent('uspto');
        const family = await bounded(run('get_family', { patent_number: publication, view: 'full' }, ctx)).catch((error) => {
            if (error === OUT_OF_TIME) {
                throw new ToolError(503, ErrorCodes.upstream_unavailable, 'The family read did not answer within the time budget. Retry shortly.', { retry_after: 30 });
            }
            throw error;
        });
        const collected = { publication, family, biblio: {}, usGrants: {}, enriched: {} };
        const members = walkOrder(familyMembers(family, publication), publication);
        // Claimed before the read starts, so two members that share a number read it once.
        const claimedBiblio = new Set();
        const claimedApplications = new Set();
        const walked = new Set();
        let next = 0;
        let readsOk = 0;
        let enrichedGrants = 0;
        const capped = [];
        const budgetCapped = [];
        const halted = () => walk.failed || walk.stop !== undefined || walk.pastHardDeadline || now() >= deadline;
        const read = async (name, input) => {
            if (halted()) {
                throw OUT_OF_TIME;
            }
            if (OFFICE_OF_TOOL[name] === 'epo') {
                // The EPO reads are the walk: with the share spent, no further member can be read.
                const spent = shareSpent('epo');
                if (spent) {
                    walk.epoShare = spent;
                    walk.stop = { reason: 'data_budget' };
                    throw OUT_OF_TIME;
                }
            }
            try {
                const data = await bounded(run(name, input, ctx));
                readsOk += 1;
                return { ok: true, data };
            }
            catch (error) {
                if (error === OUT_OF_TIME) {
                    throw error;
                }
                // softFailure rethrows what must fail the call, before any stop is recorded.
                const failure = softFailure(error);
                // An office rate limit, a busy shared quota, a spent budget: no further read starts anywhere.
                walk.stop ??= stopOf(error);
                return { ok: false, error: failure };
            }
        };
        const walkMember = async (member) => {
            for (const number of member.publications) {
                if (claimedBiblio.has(number)) {
                    continue;
                }
                claimedBiblio.add(number);
                collected.biblio[number] = await read('get_bibliography', {
                    patent_number: number,
                    include_designated_states: false,
                    // Every cited reference: the matrix counts them all, not the page of a chat answer.
                    view: 'full',
                });
            }
            const grantNumber = usGrantNumber(member.representative);
            if (!grantNumber) {
                return;
            }
            if (enrichedGrants >= EXAMINER_BASELINE_US_ENRICHED_CAP) {
                capped.push(member.representative);
                return;
            }
            const usptoSpent = halted() ? undefined : shareSpent('uspto');
            if (usptoSpent) {
                walk.usptoShare ??= usptoSpent;
                capped.push(member.representative);
                budgetCapped.push(member.representative);
                return;
            }
            enrichedGrants += 1;
            const grant = await read('get_us_grant', { patent_number: grantNumber });
            collected.usGrants[member.representative] = grant;
            const application = grant.ok ? usApplicationNumber(grant.data) : null;
            if (application && !claimedApplications.has(application)) {
                claimedApplications.add(application);
                collected.enriched[application] = await read('search_office_action_citations', {
                    application_number: application,
                    size: ENRICHED_PAGE_SIZE,
                    offset: 0,
                    examiner_cited_only: false,
                });
            }
        };
        const worker = async () => {
            while (!halted() && next < members.length) {
                const member = members[next++];
                try {
                    await walkMember(member);
                }
                catch (error) {
                    if (error === OUT_OF_TIME) {
                        return;
                    }
                    walk.failed = true;
                    throw error;
                }
                walked.add(member.representative);
            }
        };
        await Promise.all(Array.from({ length: Math.min(MEMBER_CONCURRENCY, members.length) }, worker));
        const spentBudget = walk.stop?.budget;
        if (spentBudget && readsOk === 0) {
            // The budget was spent before any member read answered: the usual 429 says it best.
            throw spentBudget;
        }
        collected.walked = members.filter((m) => walked.has(m.representative)).map((m) => m.representative);
        collected.capped = capped.filter((representative) => walked.has(representative));
        const cappedByBudget = budgetCapped.filter((representative) => walked.has(representative));
        if (cappedByBudget.length) {
            collected.budgetCapped = cappedByBudget;
        }
        // A stop refused at least one read, so the Baseline is partial even when every member was started.
        const complete = walked.size === members.length && walk.stop === undefined;
        const reason = complete ? undefined : (walk.stop?.reason ?? 'time_budget');
        const dataBudget = spentBudget
            ? {
                office: spentBudget.provider,
                state: 'spent',
                code: spentBudget.code,
                resetsAt: spentBudget.resetsAt.toISOString(),
                message: spentBudget.message,
                ...host.errorDetails?.(spentBudget),
            }
            : reason === 'data_budget'
                ? walk.epoShare
                : cappedByBudget.length
                    ? walk.usptoShare
                    : undefined;
        const retryAfterSeconds = complete ? undefined : walk.stop?.retryAfterSeconds;
        collected.coverage = {
            complete,
            membersTotal: members.length,
            membersWalked: walked.size,
            budgetMs,
            ...(reason ? { reason } : {}),
            ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
            ...(dataBudget ? { dataBudget } : {}),
        };
        return collected;
    }
    finally {
        clearTimeout(hardTimer);
    }
}
function asRecord(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}
function asArray(value) {
    return Array.isArray(value) ? value : [];
}
function str(value, key) {
    const raw = asRecord(value)?.[key];
    if (typeof raw !== 'string') {
        return null;
    }
    const trimmed = raw.trim();
    return trimmed ? trimmed : null;
}
/**
 * The members of a `get_family` answer, from its `representatives` block (one
 * entry per application). An answer without that block falls back to one member
 * per distinct publication row, so nothing is dropped.
 */
export function familyMembers(family, requested) {
    const representatives = asRecord(asRecord(family)?.representatives)?.members;
    let members;
    if (Array.isArray(representatives)) {
        members = representatives.flatMap((entry) => {
            const representative = asRecord(entry)?.representativePublication;
            if (typeof representative !== 'string') {
                return [];
            }
            const publications = asArray(asRecord(entry)?.publications).filter((p) => typeof p === 'string');
            const application = asRecord(entry)?.application;
            return [{
                    office: officeOf(representative),
                    docdbApplication: typeof application === 'string' ? application : null,
                    representative,
                    publications: publications.length ? publications : [representative],
                }];
        });
    }
    else {
        const seen = [];
        for (const row of asArray(asRecord(family)?.members)) {
            const number = asRecord(row)?.publication;
            if (typeof number === 'string' && !seen.includes(number)) {
                seen.push(number);
            }
        }
        members = seen.map((number) => ({
            office: officeOf(number),
            docdbApplication: null,
            representative: number,
            publications: [number],
        }));
    }
    if (members.length === 0) {
        // A family read that names no member still has the requested document:
        // read it alone rather than report an empty walk.
        members.push({ office: officeOf(requested), docdbApplication: null, representative: requested, publications: [requested] });
    }
    return members;
}
/** The office of a publication number: its two-letter prefix. */
function officeOf(publication) {
    return publication.slice(0, 2).toUpperCase();
}
/**
 * The bare patent number of a US grant publication (`US7722129B2` → `7722129`),
 * the input `get_us_grant` takes. Null for anything that is not a US utility
 * grant (B1/B2): only a grant resolves this way.
 */
export function usGrantNumber(publication) {
    const match = /^US(?<digits>\d+)(?<kind>B1|B2)$/.exec(publication);
    return match?.groups?.digits ?? null;
}
/** The USPTO application number a `get_us_grant` answer names. */
function usApplicationNumber(grant) {
    const record = asRecord(grant);
    const direct = record?.applicationNumberText;
    if (typeof direct === 'string' && direct) {
        return direct;
    }
    const nested = asRecord(asArray(record?.patentFileWrapperDataBag)[0])?.applicationNumberText;
    return typeof nested === 'string' && nested ? nested : null;
}
/** Why the walk stopped, as a `not_walked` gap row says it. */
function stopText(coverage) {
    switch (coverage?.reason) {
        case 'upstream_rate_limit':
            return 'an office rate limit stopped the walk';
        case 'shared_quota':
            return "FlowLeap's shared office quota was busy and stopped the walk";
        case 'data_budget':
            return coverage.dataBudget?.state === 'call_share'
                ? "this call spent its share of today's shared patent-data budget"
                : "today's shared patent-data budget is spent";
        default:
            return 'the time budget ran out';
    }
}
/** Build the Baseline from the raw answers. Pure: no I/O, no model. */
export function assembleBaseline(collected) {
    const members = familyMembers(collected.family, collected.publication);
    const offices = [];
    const requestedOffice = officeOf(collected.publication);
    if (members.some((m) => m.office === requestedOffice)) {
        offices.push(requestedOffice);
    }
    for (const member of members) {
        if (!offices.includes(member.office)) {
            offices.push(member.office);
        }
    }
    const rows = new Map();
    const membersWalked = [];
    const gaps = [];
    const read = collected.walked ? new Set(collected.walked) : null;
    for (const member of members) {
        if (read && !read.has(member.representative)) {
            const coverage = collected.coverage;
            gaps.push({
                office: member.office,
                member: member.representative,
                source: SOURCE_OPS,
                reason: 'not_walked',
                message: `not read: ${stopText(coverage)} after ${coverage?.membersWalked ?? read.size} of ` +
                    `${coverage?.membersTotal ?? members.length} family members (${member.representative})`,
            });
            continue;
        }
        const publications = member.publications.map((number) => readPublication(number, collected.biblio[number], member.office, rows));
        for (const failed of publications.filter((p) => p.status === 'read_failed')) {
            gaps.push({
                office: member.office,
                member: member.representative,
                source: SOURCE_OPS,
                reason: 'read_failed',
                message: `could not read citations from ${member.office} (${failed.publication})${describeError(failed.error)}`,
            });
        }
        if (publications.every((p) => p.status !== 'read')) {
            gaps.push({
                office: member.office,
                member: member.representative,
                source: SOURCE_OPS,
                reason: 'no_citation_record',
                message: `no citation record from ${member.office} (${member.representative})`,
            });
        }
        let usptoEnriched;
        if (usGrantNumber(member.representative)) {
            usptoEnriched = readEnriched(collected, member.representative, member.office, rows);
            if (usptoEnriched.status !== 'read') {
                gaps.push({
                    office: member.office,
                    member: member.representative,
                    source: SOURCE_ENRICHED,
                    reason: usptoEnriched.status,
                    message: enrichedGapMessage(member.representative, usptoEnriched, collected.budgetCapped?.includes(member.representative) === true),
                });
            }
        }
        const walked = {
            office: member.office,
            representativePublication: member.representative,
            docdbApplication: member.docdbApplication,
            publications,
        };
        if (usptoEnriched) {
            walked.usptoEnriched = usptoEnriched;
        }
        membersWalked.push(walked);
    }
    const documents = [...rows.values()];
    for (const document of documents) {
        for (const cell of Object.values(document.cells)) {
            cell.text = cellText(cell.citations);
        }
    }
    documents.sort((a, b) => examinerRank(b) - examinerRank(a) || compareStrings(a.document, b.document));
    const baseline = { publication: collected.publication, offices, membersWalked, documents, gaps, dedupe: 'docdb-number' };
    if (collected.coverage) {
        baseline.coverage = collected.coverage;
    }
    return baseline;
}
/** Byte order, as the reference implementation sorts (not locale order). */
function compareStrings(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}
function enrichedGapMessage(representative, enriched, byBudget = false) {
    const application = enriched.applicationNumber ?? '?';
    switch (enriched.status) {
        case 'not_resolved':
            return `US application number not resolved for ${representative}${describeError(enriched.error)}`;
        case 'capped':
            if (byBudget) {
                return `USPTO enriched citations not read for ${representative}: this call spent its share of today's shared patent-data budget for USPTO ODP`;
            }
            return `USPTO enriched citations not read for ${representative}: one call reads them for ${EXAMINER_BASELINE_US_ENRICHED_CAP} US grants (the USPTO rate limit)`;
        case 'read_failed':
            return `could not read USPTO enriched citations for ${representative} (application ${application})${describeError(enriched.error)}`;
        default:
            return `no USPTO enriched-citation record for ${representative} (application ${application})`;
    }
}
function describeError(error) {
    if (!error) {
        return '';
    }
    const parts = [error.status === null ? null : String(error.status), error.code].filter((p) => !!p);
    return parts.length ? `: ${parts.join(' ')}` : '';
}
/** 2: any examiner citation; 1: a category but no examiner citation; 0: the rest. */
function examinerRank(document) {
    let rank = 0;
    for (const cell of Object.values(document.cells)) {
        for (const citation of cell.citations) {
            if (citation.citedBy === 'examiner') {
                return 2;
            }
            if (citation.category !== undefined) {
                rank = 1;
            }
        }
    }
    return rank;
}
function readPublication(publication, read, office, rows) {
    const result = { publication, status: 'no_citation_record', citedCount: 0, examinerCount: 0, applicantCount: 0 };
    if (!read || !read.ok) {
        result.status = 'read_failed';
        if (read && !read.ok) {
            result.error = read.error;
        }
        return result;
    }
    const references = asRecord(read.data)?.citedReferences;
    if (!Array.isArray(references) || references.length === 0) {
        return result;
    }
    result.status = 'read';
    result.citedCount = references.length;
    for (const reference of references) {
        const citedBy = str(reference, 'citedBy') ?? 'unknown';
        if (citedBy === 'examiner') {
            result.examinerCount++;
        }
        else if (citedBy === 'applicant') {
            result.applicantCount++;
        }
        const npl = str(reference, 'npl');
        const docId = str(reference, 'docId');
        const key = docId ? docKey(docId) : npl ? `NPL: ${npl}` : null;
        if (!key) {
            continue;
        }
        const citation = { source: SOURCE_OPS, citing: publication, citedBy };
        assignIfPresent(citation, 'category', str(reference, 'category'));
        assignIfPresent(citation, 'relevantClaims', str(reference, 'relevantClaims'));
        const pairs = categoryClaimsOf(reference);
        if (pairs.length) {
            citation.categoryClaims = pairs;
        }
        assignIfPresent(citation, 'phase', str(reference, 'phase'));
        const passages = asArray(asRecord(reference)?.relevantPassages).filter((p) => typeof p === 'string');
        if (passages.length) {
            citation.relevantPassages = passages;
        }
        addCitation(rows, key, str(reference, 'kind'), docId ? null : npl, office, citation);
    }
    return result;
}
function categoryClaimsOf(reference) {
    return asArray(asRecord(reference)?.categoryClaims).flatMap((pair) => {
        const category = str(pair, 'category');
        return category ? [{ category, claims: str(pair, 'claims') }] : [];
    });
}
function assignIfPresent(citation, key, value) {
    if (value !== null) {
        citation[key] = value;
    }
}
function readEnriched(collected, representative, office, rows) {
    const result = { applicationNumber: null, status: 'not_resolved', rows: 0, total: null, unidentifiedRows: 0 };
    if (collected.capped?.includes(representative)) {
        result.status = 'capped';
        return result;
    }
    const grant = collected.usGrants[representative];
    if (!grant) {
        return result;
    }
    if (!grant.ok) {
        result.error = grant.error;
        return result;
    }
    result.applicationNumber = usApplicationNumber(grant.data);
    const application = result.applicationNumber;
    if (!application) {
        return result;
    }
    const read = collected.enriched[application];
    if (!read || !read.ok) {
        result.status = 'read_failed';
        if (read && !read.ok) {
            result.error = read.error;
        }
        return result;
    }
    const total = asRecord(read.data)?.total;
    result.total = typeof total === 'number' ? total : null;
    const citations = asArray(asRecord(read.data)?.citations);
    result.rows = citations.length;
    result.status = citations.length ? 'read' : 'no_citation_record';
    for (const row of citations) {
        const record = asRecord(row);
        const isNpl = record?.isNPL === true;
        const citedText = str(row, 'citedDocument');
        const reference = str(record?.documentReference, 'publicationNumber');
        let key;
        let npl = null;
        if (isNpl && citedText) {
            key = `NPL: ${citedText}`;
            npl = citedText;
        }
        else if (reference) {
            key = docKey(reference);
        }
        else if (citedText) {
            key = docKey(citedText);
        }
        else {
            result.unidentifiedRows++;
            continue;
        }
        const citedBy = record?.examinerCited === true ? 'examiner' : record?.applicantCited === true ? 'applicant' : 'unknown';
        const citation = { source: SOURCE_ENRICHED, citing: application, citedBy };
        assignIfPresent(citation, 'category', str(row, 'category'));
        assignIfPresent(citation, 'relevantClaims', str(row, 'rejectedClaims'));
        assignIfPresent(citation, 'officeActionDate', str(row, 'officeActionDate')?.slice(0, 10) ?? null);
        assignIfPresent(citation, 'officeActionType', str(row, 'officeActionType'));
        addCitation(rows, key, null, npl, office, citation);
    }
    return result;
}
function addCitation(rows, key, kind, npl, office, citation) {
    let row = rows.get(key);
    if (!row) {
        row = { document: key, kinds: [], familyId: null, cells: {} };
        if (npl) {
            row.npl = npl;
        }
        rows.set(key, row);
    }
    if (kind && !row.kinds.includes(kind)) {
        row.kinds.push(kind);
    }
    const cell = (row.cells[office] ??= { text: '', citations: [] });
    const signature = JSON.stringify(citation);
    if (!cell.citations.some((c) => JSON.stringify(c) === signature)) {
        cell.citations.push(citation);
    }
}
/**
 * The dedupe key of a cited patent document: country + number, uppercase,
 * punctuation and kind code removed, so OPS's `US2007052285` and USPTO's
 * `US 2007/0052285` (or `US20070052285`) meet on one row.
 */
export function docKey(raw) {
    const compact = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (compact.length < 3) {
        return compact;
    }
    const country = compact.slice(0, 2);
    let body = compact.slice(2);
    // Drop a trailing kind code (A, A1, B2, …) that follows a digit.
    let end = body.length;
    if (end >= 2 && /\d/.test(body[end - 1]) && /[A-Z]/.test(body[end - 2])) {
        end -= 2;
    }
    else if (end >= 1 && /[A-Z]/.test(body[end - 1])) {
        end -= 1;
    }
    if (end > 0 && /\d/.test(body[end - 1])) {
        body = body.slice(0, end);
    }
    // USPTO writes pre-grant publications as year + 7 digits; DOCDB as year + 6.
    // The extra digit is a leading zero.
    if (country === 'US' && /^(19|20)\d{2}0\d{6}$/.test(body)) {
        return `US${body.slice(0, 4)}${body.slice(5)}`;
    }
    return `${country}${body}`;
}
/**
 * The OPS label of one categorised citation. With per-category claim lists
 * (`categoryClaims`) each category names its own claims (`X cl. 13, A cl.
 * 1,5,9`); without them, the combined category and the one claim list.
 */
function categoryLabel(citation, category) {
    if (citation.categoryClaims?.length) {
        return citation.categoryClaims.map((p) => (p.claims ? `${p.category} cl. ${p.claims}` : p.category)).join(', ');
    }
    return citation.relevantClaims ? `${category} cl. ${citation.relevantClaims}` : category;
}
/**
 * The cell text for one office: each distinct citation as category plus cited
 * claims, the citing side named when it is not the examiner. A bare `applicant`
 * (or `examiner`) appears only when no citation of the document in that office
 * carries a category.
 */
export function cellText(citations) {
    const labelled = [];
    const bare = [];
    for (const citation of citations) {
        if (citation.category === undefined) {
            if (!bare.includes(citation.citedBy)) {
                bare.push(citation.citedBy);
            }
            continue;
        }
        let label = categoryLabel(citation, citation.category);
        if (citation.source === SOURCE_ENRICHED) {
            label += citation.officeActionDate ? ` (US OA ${citation.officeActionDate})` : ' (US OA)';
        }
        if (citation.citedBy !== 'examiner') {
            label += ` [${citation.citedBy}]`;
        }
        if (!labelled.includes(label)) {
            labelled.push(label);
        }
    }
    if (labelled.length) {
        return labelled.join('; ');
    }
    return (bare.includes('examiner') ? bare.filter((b) => b !== 'applicant') : bare).join('; ');
}
// ============================================================================
// Tool definition
// ============================================================================
export const EXAMINER_BASELINE_DESCRIPTION = 'Examiner Baseline — every document cited across a granted patent\'s family, by office; computed, not assembled. ' +
    'One call walks the INPADOC family (get_family), reads the references-cited block of every publication of every ' +
    'member (EPO OPS bibliography) and, for each US grant, the USPTO enriched office-action citations ' +
    '(get_us_grant then search_office_action_citations), and returns one matrix: `documents[]` (one row per cited ' +
    'document, deduplicated by DOCDB number, kind dropped; family dedupe not applied, so `familyId` is null) × ' +
    '`offices[]`. Provenance: every category, claim list and count is copied from those office records by code, ' +
    'never inferred by a model; each cell keeps its `citations[]` verbatim with `source` (ops_biblio or ' +
    'uspto_enriched) and `citing` (the citing publication or US application). `membersWalked[]` gives each ' +
    'office\'s own counts per publication. `categoryClaims` pairs each search-report category with its own claims ' +
    'where OPS separates them (`category` and `relevantClaims` stay verbatim). A `gaps[]` row means that office ' +
    'returned no citation record or could not be read for that member: report it as a gap, never as "nothing cited". ' +
    'Each non-patent row (`npl`) carries `nplWork`: its OpenAlex record (title, DOI, abstract preview) when `status` ' +
    'is matched, similar works under `candidates` when none is certain, or why there is none; `nplResolution` counts them. ' +
    'A large family is read within a time budget, the requested member first: `coverage.complete: false` means the ' +
    '`not_walked` gap rows are members not read, so say the Baseline is partial; never report them as "nothing cited". ' +
    '`coverage.reason` says why: time_budget; upstream_rate_limit (an office answered 429); shared_quota (FlowLeap\'s shared ' +
    'office quota was busy; retry after `coverage.retryAfterSeconds`); data_budget (the user\'s shared patent-data budget). ' +
    'When `coverage.dataBudget` is present, tell the user its `message`: `state` spent means today\'s budget is used up, ' +
    'call_share means this call spent its share (a third of the daily budget per office) and a later call reads more. ' +
    'A partial Baseline is not cached, but the reads it made are, so the next call goes further. USPTO enriched citations are ' +
    `read for ${EXAMINER_BASELINE_US_ENRICHED_CAP} US grants per call, the requested one first; the rest are \`capped\` gap rows. ` +
    `The answer is cut to size: \`documents[]\` holds the first \`limit\` rows (default ${EXAMINER_BASELINE_DEFAULT_LIMIT}, examiner-cited first) of ` +
    `\`documentsTotal\`, \`membersWalked[]\` the first \`members_limit\` (default ${EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT}) of \`membersWalkedTotal\`, ` +
    `\`gaps[]\` the first \`gaps_limit\` (default ${EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT}) of \`gapsTotal\`; \`gapSummary\` counts every gap by reason, source and office. ` +
    'Cite the Baseline from this tool; do not rebuild it from the individual reads.';
/**
 * Give every NPL row its OpenAlex record, through the get_npl_work handler (the
 * same cache and matching as the tool). A failed lookup stays on its row as
 * `lookup_failed`; it never fails the Baseline. Mutates and returns `baseline`.
 */
export async function attachNplWorks(baseline, run, ctx) {
    await attachNplWorksWithin(baseline, run, ctx);
    return baseline;
}
/**
 * attachNplWorks with a hard limit: lookups that take longer than `withinMs`
 * are abandoned as a whole (nothing half-attached) and every NPL row is
 * `skipped`. True when the records were attached.
 */
async function attachNplWorksWithin(baseline, run, ctx, withinMs) {
    const rows = baseline.documents.filter((d) => d.npl);
    const lookups = resolveNplReferences(rows.map((d) => d.npl), async (reference) => (await run('get_npl_work', { reference }, ctx)));
    let timer;
    const resolved = withinMs === undefined
        ? await lookups
        : await Promise.race([
            lookups,
            new Promise((resolve) => {
                timer = setTimeout(() => resolve(null), Math.max(0, withinMs));
            }),
        ]).finally(() => clearTimeout(timer));
    if (!resolved) {
        skipNplWorks(baseline);
        return false;
    }
    const { byReference, stats } = resolved;
    for (const row of rows) {
        row.nplWork = byReference.get(row.npl) ?? SKIPPED;
    }
    baseline.nplResolution = stats;
    return true;
}
/**
 * No time left for the OpenAlex lookups: every NPL row is `skipped` (the
 * status get_npl_work resolves one by one), and `nplResolution` says so.
 */
export function skipNplWorks(baseline) {
    const rows = baseline.documents.filter((d) => d.npl);
    for (const row of rows) {
        row.nplWork = SKIPPED;
    }
    const references = new Set(rows.map((d) => d.npl)).size;
    baseline.nplResolution = { references, matched: 0, candidates: 0, notFound: 0, failed: 0, skipped: references };
    return baseline;
}
/**
 * A failure that can go away on a later call: no status (a read that never
 * answered), a timeout (408), a rate limit or a spent budget (429), an
 * office-side fault (5xx). Any other 4xx is permanent: the office answers the
 * same every time (a 404, or the 422 of a number such as SG10201707569YA), so
 * it is a stable gap row.
 */
export function isTransientFailure(error) {
    if (!error || error.status === null) {
        return true;
    }
    return error.status === 408 || error.status === 429 || error.status >= 500;
}
/**
 * True when a read behind the Baseline failed in a way a later call can mend
 * (a biblio, grant, enriched or NPL read). Such a Baseline is not cached. A
 * permanent failure does not count: it would keep its family out of the cache
 * for ever.
 */
export function hasTransientFailure(baseline) {
    if ((baseline.nplResolution?.failed ?? 0) > 0) {
        return true;
    }
    return baseline.membersWalked.some((member) => member.publications.some((p) => p.status === 'read_failed' && isTransientFailure(p.error)) ||
        (member.usptoEnriched !== undefined &&
            (member.usptoEnriched.status === 'read_failed' || member.usptoEnriched.error !== undefined) &&
            isTransientFailure(member.usptoEnriched.error)));
}
/**
 * The first `limit` matrix rows (examiner-cited first), with the whole
 * matrix's size beside them. Never mutates `baseline`.
 */
export function limitDocuments(baseline, limit) {
    return {
        ...baseline,
        documents: baseline.documents.slice(0, limit),
        documentsTotal: baseline.documents.length,
        documentsReturned: Math.min(limit, baseline.documents.length),
    };
}
/** 0: a gap of the requested member; 1: a read gap; 2: `capped`; 3: `not_walked` (the summary counts those). */
function gapRank(gap, requested) {
    if (gap.member === requested) {
        return 0;
    }
    return gap.reason === 'not_walked' ? 3 : gap.reason === 'capped' ? 2 : 1;
}
/** Every gap row counted by reason and source, in first-seen order. */
export function summarizeGaps(gaps) {
    const groups = new Map();
    for (const gap of gaps) {
        const key = `${gap.reason}|${gap.source}`;
        let group = groups.get(key);
        if (!group) {
            group = { reason: gap.reason, source: gap.source, count: 0, byOffice: {} };
            groups.set(key, group);
        }
        group.count += 1;
        group.byOffice[gap.office] = (group.byOffice[gap.office] ?? 0) + 1;
    }
    return [...groups.values()];
}
/**
 * The answer: the first `limit` matrix rows, the first `membersLimit` members
 * (the requested one first) and the first `gapsLimit` gap rows (the most
 * specific first), each list with its total, and `gapSummary` over every gap.
 * The cache keeps the whole Baseline, so a higher limit costs no second walk
 * of a complete Baseline. Never mutates `baseline`.
 */
export function limitAnswer(baseline, limits) {
    const requested = baseline.membersWalked.find((m) => m.representativePublication === baseline.publication || m.publications.some((p) => p.publication === baseline.publication));
    const members = requested ? [requested, ...baseline.membersWalked.filter((m) => m !== requested)] : baseline.membersWalked;
    const requestedMember = requested?.representativePublication ?? baseline.publication;
    // A stable sort: within one rank the rows keep family order.
    const gaps = [...baseline.gaps].sort((a, b) => gapRank(a, requestedMember) - gapRank(b, requestedMember));
    return {
        ...limitDocuments(baseline, limits.limit),
        membersWalked: members.slice(0, limits.membersLimit),
        membersWalkedTotal: members.length,
        membersWalkedReturned: Math.min(limits.membersLimit, members.length),
        gaps: gaps.slice(0, limits.gapsLimit),
        gapsTotal: gaps.length,
        gapsReturned: Math.min(limits.gapsLimit, gaps.length),
        gapSummary: summarizeGaps(baseline.gaps),
    };
}
/**
 * The tool, bound to a runner over the office tools' own handlers. One call
 * fans out to many upstream reads (a biblio per family publication, a grant
 * and an enriched read per US grant: ten for a small family, hundreds for a
 * large one), so a host that rate-limits per tool gives it a lower limit (the
 * backend: 10 per minute).
 */
export function examinerBaselineTool(run) {
    return tool({
        name: 'examiner_baseline',
        annotations: { title: 'Examiner Baseline' },
        access: 'epoOps',
        description: EXAMINER_BASELINE_DESCRIPTION,
        input: z.object({
            publication: flexibleId(2).describe('Publication number of a family member with its kind, e.g. EP2110298B1 or US7722129B2. The whole INPADOC family is walked.'),
            limit: lenientNumber(z
                .number()
                .int()
                .min(1)
                .max(EXAMINER_BASELINE_MAX_LIMIT)
                .default(EXAMINER_BASELINE_DEFAULT_LIMIT)
                .describe(`Matrix rows to return, examiner-cited first (default ${EXAMINER_BASELINE_DEFAULT_LIMIT}, max ${EXAMINER_BASELINE_MAX_LIMIT}). ` +
                '`documentsTotal` gives the size of the whole matrix; ask again with a higher limit only when the rest is needed.')),
            members_limit: lenientNumber(z
                .number()
                .int()
                .min(1)
                .max(EXAMINER_BASELINE_MAX_LIMIT)
                .default(EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT)
                .describe(`Entries of \`membersWalked[]\` to return, the requested member first (default ${EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT}, max ${EXAMINER_BASELINE_MAX_LIMIT}). ` +
                '`membersWalkedTotal` gives the number of members read.')),
            gaps_limit: lenientNumber(z
                .number()
                .int()
                .min(1)
                .max(EXAMINER_BASELINE_MAX_LIMIT)
                .default(EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT)
                .describe(`Rows of \`gaps[]\` to return (default ${EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT}, max ${EXAMINER_BASELINE_MAX_LIMIT}). ` +
                '`gapsTotal` gives the number of gap rows and `gapSummary` counts all of them by reason, source and office.')),
        }),
        handler: async (input, ctx) => {
            const publication = input.publication.trim();
            const cacheKey = getCacheKey('examiner-baseline', {
                shape: EXAMINER_BASELINE_SHAPE_VERSION,
                ops: OPS_RESPONSE_SHAPE_VERSION,
                npl: NPL_RESOLVE_SHAPE_VERSION,
                publication,
            });
            const { cache } = ctx.connectors.host;
            const limits = { limit: input.limit, membersLimit: input.members_limit, gapsLimit: input.gaps_limit };
            const cached = await cache?.get(cacheKey);
            if (cached !== undefined && cached !== null) {
                recordCacheRead(true);
                return limitAnswer(structuredClone(cached), limits);
            }
            const now = () => ctx.connectors.host.now();
            const deadline = now() + EXAMINER_BASELINE_BUDGET_MS;
            const assembled = assembleBaseline(await collectBaseline(publication, run, ctx));
            const nplInTime = deadline - now() >= NPL_MIN_REMAINING_MS;
            // The OpenAlex lookups share the walk's hard deadline: the budget plus the grace.
            const nplRead = nplInTime && (await attachNplWorksWithin(assembled, run, ctx, deadline + EXAMINER_BASELINE_GRACE_MS - now()));
            const baseline = nplRead ? assembled : skipNplWorks(assembled);
            // Cache the whole Baseline only: not a partial walk, not one a budget cut short, not one
            // with a failure a later call can mend. A permanent 4xx read is a stable gap and is cached.
            if (!hasTransientFailure(baseline) &&
                baseline.coverage?.complete !== false &&
                baseline.coverage?.dataBudget === undefined &&
                nplRead) {
                await cache?.set(cacheKey, structuredClone(baseline), BASELINE_TTL);
            }
            return limitAnswer(baseline, limits);
        },
    });
}
//# sourceMappingURL=examiner-baseline.js.map