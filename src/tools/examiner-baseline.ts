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
import type { PatentOffice } from '../host.js';
import {
	NPL_RESOLVE_SHAPE_VERSION,
	SKIPPED,
	resolveNplReferences,
	type NplResolution,
	type NplResolutionStats,
	type NplWorkSummary,
} from '../npl-resolve/index.js';
import { OpsDeadlineExceededError } from '../ops/deadline.js';
import { OPS_RESPONSE_SHAPE_VERSION } from '../ops/types.js';
import type { ToolContext, ToolDefinition } from './definition.js';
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

type Json = Record<string, unknown>;

// ============================================================================
// Collection (I/O)
// ============================================================================

/** Run one sibling tool in process: input validated by its own schema, handler called directly. */
export type ToolRunner = (name: string, input: Json, ctx: ToolContext) => Promise<unknown>;

export interface ReadError {
	status: number | null;
	code: string | null;
	message: string | null;
}

/** One tool answer as the walk keeps it: the data, or a failure recorded as a gap. */
export type Read = { ok: true; data: unknown } | { ok: false; error: ReadError };

/** Everything the providers answered, before any interpretation. */
export interface Collected {
	publication: string;
	family: unknown;
	/** Biblio read per publication number. */
	biblio: Record<string, Read>;
	/** Per US representative publication: the grant read that resolves the application number. */
	usGrants: Record<string, Read>;
	/** Per USPTO application number: the enriched-citation read. */
	enriched: Record<string, Read>;
	/**
	 * Representatives of the members the walk read. Absent: every member was
	 * read (a Collected built by hand, as the tests do).
	 */
	walked?: string[];
	/** Representatives of US grants whose enriched citations were not read: over the per-call cap. */
	capped?: string[];
	/** The members of `capped` that were left out because of the live data budget, not the cap. */
	budgetCapped?: string[];
	/** Absent: a complete walk with no budget recorded. */
	coverage?: Coverage;
}

/** A live data budget that limited the call (ADR 0026). The agent tells the user. */
export interface DataBudgetStop {
	office: PatentOffice;
	/**
	 * `spent`: the user's budget for today is used up (the office read was
	 * refused). `call_share`: this call spent its share of the budget; a later
	 * call continues, because the reads it made are cached.
	 */
	state: 'spent' | 'call_share';
	/** `spent` only: the code the refused read carried (`live_data_budget_exhausted` or `trial_data_budget_exhausted`). */
	code?: string;
	/** Budgeted reads this call made on the office, when the host counts them. */
	spentByCall?: number;
	/** Reads left today on the office, when the host counts them. */
	remaining?: number;
	/** The daily budget of the office, when the host counts it. */
	cap?: number;
	/** When the budget resets (ISO 8601). */
	resetsAt?: string;
	/** What to tell the user. */
	message: string;
	/** Where the human adds an own key, when the host has such a page. */
	keysPageUrl?: unknown;
	nextStep?: unknown;
}

/** How much of the family the Baseline covers. */
export interface Coverage {
	/** False when the walk stopped before every read of every member was made. */
	complete: boolean;
	membersTotal: number;
	membersWalked: number;
	/** The budget the walk had, in ms. */
	budgetMs: number;
	/**
	 * Why the walk stopped early. Absent on a complete walk. `shared_quota`:
	 * FlowLeap's shared office quota was busy. `data_budget`: the user's live
	 * data budget, see `dataBudget`.
	 */
	reason?: 'time_budget' | 'upstream_rate_limit' | 'shared_quota' | 'data_budget';
	/** Seconds to wait before the next call, when the office or the quota named them. */
	retryAfterSeconds?: number;
	/**
	 * Set when a live data budget limited the call: with `reason: data_budget`
	 * when it stopped the walk, and without a reason when it only left USPTO
	 * enriched reads out (`capped` gap rows).
	 */
	dataBudget?: DataBudgetStop;
}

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
function softFailure(error: unknown): ReadError {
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

/** Why a failed read stops the whole walk: the condition holds for every later read too. */
interface WalkStop {
	reason: 'upstream_rate_limit' | 'shared_quota' | 'data_budget';
	retryAfterSeconds?: number;
	/** The typed error of a spent budget. */
	budget?: LiveDataBudgetExhaustedError;
}

function seconds(value: unknown): number | undefined {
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
function stopOf(error: unknown): WalkStop | undefined {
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
const OFFICE_OF_TOOL: Readonly<Record<string, PatentOffice>> = {
	get_family: 'epo',
	get_bibliography: 'epo',
	get_us_grant: 'uspto',
	search_office_action_citations: 'uspto',
};

const OFFICE_LABELS: Readonly<Record<PatentOffice, string>> = { epo: 'EPO OPS', uspto: 'USPTO ODP' };

/**
 * The budgeted reads one call may make on an office: a third of the daily
 * budget (EXAMINER_BASELINE_BUDGET_DIVISOR), and never more than half of what
 * was left when the call started. So one large family cannot spend the user's
 * day (300 a day: at most 100 per call), and a call never takes a low budget
 * to zero by itself. At least 1, so a read is tried and a spent budget answers
 * its own typed error.
 */
export function callShare(budget: { remaining: number; cap: number }): number {
	return Math.max(1, Math.min(Math.floor(budget.cap / EXAMINER_BASELINE_BUDGET_DIVISOR), Math.ceil(budget.remaining / 2)));
}

/** The requested member first, so the document the user asked about is always walked. */
function walkOrder(members: FamilyMember[], publication: string): FamilyMember[] {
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
export async function collectBaseline(
	publication: string,
	run: ToolRunner,
	ctx: ToolContext,
	budgetMs: number = EXAMINER_BASELINE_BUDGET_MS,
	graceMs: number = EXAMINER_BASELINE_GRACE_MS
): Promise<Collected> {
	const { host } = ctx.connectors;
	const now = () => host.now();
	const deadline = now() + budgetMs;
	// What the workers share. An object, so a write inside a closure is seen by the type checker.
	const walk: {
		/** A stop status (key gate, sign-in, plan): every worker ends and the call answers the error. */
		failed: boolean;
		pastHardDeadline: boolean;
		stop?: WalkStop;
		/** The EPO share of this call is spent: the walk stops. */
		epoShare?: DataBudgetStop;
		/** The USPTO share is spent: enriched reads stop, the walk goes on. */
		usptoShare?: DataBudgetStop;
	} = { failed: false, pastHardDeadline: false };

	// The hard deadline: one timer for the whole walk. A read that loses the race is abandoned.
	let hardTimer: ReturnType<typeof setTimeout> | undefined;
	const hardDeadline = new Promise<typeof OUT_OF_TIME>((resolve) => {
		hardTimer = setTimeout(() => {
			walk.pastHardDeadline = true;
			resolve(OUT_OF_TIME);
		}, budgetMs + graceMs);
	});
	const bounded = async (work: Promise<unknown>): Promise<unknown> => {
		const first = await Promise.race([work, hardDeadline]);
		if (first === OUT_OF_TIME) {
			throw OUT_OF_TIME;
		}
		return first;
	};

	// The live data budget per office as it was when the call started. A host without the capability budgets nothing.
	const budgetAtStart = new Map<PatentOffice, { remaining: number; cap: number }>();
	/** Undefined while this call is inside its share of the office's budget; else what to tell the user. */
	const shareSpent = (office: PatentOffice): DataBudgetStop | undefined => {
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
			message:
				`This call spent its share of today's shared patent-data budget for ${OFFICE_LABELS[office]}: ` +
				`${spentByCall} live calls (${state.remaining} of ${state.cap} are left; the budget resets at ${resetsAt}). ` +
				'Call again to read more members: the reads already made are cached. ' +
				`The user's own free ${OFFICE_LABELS[office]} key lifts the limit.`,
		};
	};

	try {
		// Record both budgets before the first read, so the family read counts in the share.
		shareSpent('epo');
		shareSpent('uspto');
		const family = await bounded(run('get_family', { patent_number: publication, view: 'full' }, ctx)).catch((error: unknown) => {
			if (error === OUT_OF_TIME) {
				throw new ToolError(
					503,
					ErrorCodes.upstream_unavailable,
					'The family read did not answer within the time budget. Retry shortly.',
					{ retry_after: 30 }
				);
			}
			throw error;
		});
		const collected: Collected = { publication, family, biblio: {}, usGrants: {}, enriched: {} };
		const members = walkOrder(familyMembers(family, publication), publication);
		// Claimed before the read starts, so two members that share a number read it once.
		const claimedBiblio = new Set<string>();
		const claimedApplications = new Set<string>();
		const walked = new Set<string>();
		let next = 0;
		let readsOk = 0;
		let enrichedGrants = 0;
		const capped: string[] = [];
		const budgetCapped: string[] = [];
		const halted = () => walk.failed || walk.stop !== undefined || walk.pastHardDeadline || now() >= deadline;

		const read = async (name: string, input: Json): Promise<Read> => {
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
			} catch (error) {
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

		const walkMember = async (member: FamilyMember) => {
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
				} catch (error) {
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
		const dataBudget: DataBudgetStop | undefined = spentBudget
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
	} finally {
		clearTimeout(hardTimer);
	}
}

// ============================================================================
// Family reading
// ============================================================================

/** One family member (one application) as the walk sees it. */
export interface FamilyMember {
	office: string;
	/** DOCDB application value from the family read. A label only, never a filing number. */
	docdbApplication: string | null;
	representative: string;
	publications: string[];
}

function asRecord(value: unknown): Json | null {
	return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

function str(value: unknown, key: string): string | null {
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
export function familyMembers(family: unknown, requested: string): FamilyMember[] {
	const representatives = asRecord(asRecord(family)?.representatives)?.members;
	let members: FamilyMember[];
	if (Array.isArray(representatives)) {
		members = representatives.flatMap((entry): FamilyMember[] => {
			const representative = asRecord(entry)?.representativePublication;
			if (typeof representative !== 'string') {
				return [];
			}
			const publications = asArray(asRecord(entry)?.publications).filter((p): p is string => typeof p === 'string');
			const application = asRecord(entry)?.application;
			return [{
				office: officeOf(representative),
				docdbApplication: typeof application === 'string' ? application : null,
				representative,
				publications: publications.length ? publications : [representative],
			}];
		});
	} else {
		const seen: string[] = [];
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
function officeOf(publication: string): string {
	return publication.slice(0, 2).toUpperCase();
}

/**
 * The bare patent number of a US grant publication (`US7722129B2` → `7722129`),
 * the input `get_us_grant` takes. Null for anything that is not a US utility
 * grant (B1/B2): only a grant resolves this way.
 */
export function usGrantNumber(publication: string): string | null {
	const match = /^US(?<digits>\d+)(?<kind>B1|B2)$/.exec(publication);
	return match?.groups?.digits ?? null;
}

/** The USPTO application number a `get_us_grant` answer names. */
function usApplicationNumber(grant: unknown): string | null {
	const record = asRecord(grant);
	const direct = record?.applicationNumberText;
	if (typeof direct === 'string' && direct) {
		return direct;
	}
	const nested = asRecord(asArray(record?.patentFileWrapperDataBag)[0])?.applicationNumberText;
	return typeof nested === 'string' && nested ? nested : null;
}

// ============================================================================
// The Baseline (the response shape)
// ============================================================================

/** One category with the claims the search report cites it against (OPS pairs them). */
export interface CategoryClaims {
	category: string;
	claims: string | null;
}

export interface Citation {
	/** `ops_biblio` or `uspto_enriched`. */
	source: typeof SOURCE_OPS | typeof SOURCE_ENRICHED;
	/** The citing publication (OPS) or the USPTO application number (enriched). */
	citing: string;
	/** `examiner`, `applicant` or `unknown`, as the source states it. */
	citedBy: string;
	category?: string;
	/** OPS: the claims the search report names (first list, verbatim). Enriched: the rejected claims. */
	relevantClaims?: string;
	/**
	 * OPS only: each category with its own claim list, when the search report
	 * pairs them (a combined `X,A` then says which claims are X). Additive (#548).
	 */
	categoryClaims?: CategoryClaims[];
	phase?: string;
	relevantPassages?: string[];
	officeActionDate?: string;
	officeActionType?: string;
}

export interface OfficeCell {
	/** The rendered cell: category and cited claims, or `applicant` when only the applicant cited it. */
	text: string;
	/** Every citation behind the cell, verbatim from its source. */
	citations: Citation[];
}

export interface CitedDocument {
	/** Dedupe key: country + number without kind (`US4964287`), or `NPL: <text>`. */
	document: string;
	/** Kind codes seen across the citations. */
	kinds: string[];
	/** Always null today: no cited document's family is read. */
	familyId: null;
	npl?: string;
	/**
	 * NPL rows only: the cited paper's OpenAlex record (get_npl_work), or why
	 * there is none. Added after assembly; `matched` is the only status whose
	 * `work` is the cited record.
	 */
	nplWork?: NplWorkSummary;
	/** Per office code. An office absent here did not cite the document (or is in `gaps`). */
	cells: Record<string, OfficeCell>;
}

export interface PublicationRead {
	publication: string;
	/** `read`, `no_citation_record` (the read worked and carried no block) or `read_failed`. */
	status: 'read' | 'no_citation_record' | 'read_failed';
	/** The office's own count of entries in the block. */
	citedCount: number;
	examinerCount: number;
	applicantCount: number;
	error?: ReadError;
}

export interface EnrichedRead {
	applicationNumber: string | null;
	status: 'read' | 'no_citation_record' | 'not_resolved' | 'read_failed' | 'capped';
	rows: number;
	total: number | null;
	/** Rows that name no cited document (kept in the count, not in the matrix). */
	unidentifiedRows: number;
	error?: ReadError;
}

export interface MemberWalked {
	office: string;
	representativePublication: string;
	/** The DOCDB application value from the family read. A label, never a filing number. */
	docdbApplication: string | null;
	publications: PublicationRead[];
	/** Only on members with a US grant. */
	usptoEnriched?: EnrichedRead;
}

export interface Gap {
	office: string;
	/** The member's representative publication. */
	member: string;
	source: typeof SOURCE_OPS | typeof SOURCE_ENRICHED;
	/**
	 * `not_walked`: the walk stopped before this member was read (`coverage.reason` says why).
	 * `capped`: a US grant whose enriched citations were not read: over the per-call cap
	 * (EXAMINER_BASELINE_US_ENRICHED_CAP), or the USPTO live data budget (`coverage.dataBudget`).
	 */
	reason: 'no_citation_record' | 'read_failed' | 'not_resolved' | 'not_walked' | 'capped';
	message: string;
}

export interface Baseline {
	publication: string;
	/** Column order of the matrix: the requested office first, then the offices of the members walked. */
	offices: string[];
	membersWalked: MemberWalked[];
	/** Matrix rows: examiner-cited first, then category-only, then the rest; alphabetical within a group. */
	documents: CitedDocument[];
	/** Members or sources that returned no citation record. A gap is not "nothing cited". */
	gaps: Gap[];
	/** Country + number, kind dropped. Family-level dedupe is not applied. */
	dedupe: 'docdb-number';
	/** How the NPL rows resolved to OpenAlex records (absent before resolution runs). */
	nplResolution?: NplResolutionStats;
	/** Rows in the whole matrix. Set on the answer, with `documentsReturned`, when `limit` applies. */
	documentsTotal?: number;
	/** Rows in `documents[]` of this answer: the first `limit` of `documentsTotal`. */
	documentsReturned?: number;
	/** Members read in the whole Baseline. Set on the answer, with `membersWalkedReturned`. */
	membersWalkedTotal?: number;
	/** Entries in `membersWalked[]` of this answer: the requested member first, then family order. */
	membersWalkedReturned?: number;
	/** Gap rows in the whole Baseline. Set on the answer, with `gapsReturned`. */
	gapsTotal?: number;
	/** Rows in `gaps[]` of this answer: the requested member's first, then read gaps, then `capped`, then `not_walked`. */
	gapsReturned?: number;
	/** Every gap row counted by reason and source, with the count per office. Set on the answer. */
	gapSummary?: GapSummary[];
	/** How much of the family was read. `complete: false` means the `not_walked` gap rows are unread members. */
	coverage?: Coverage;
}

export interface GapSummary {
	reason: Gap['reason'];
	source: Gap['source'];
	count: number;
	byOffice: Record<string, number>;
}

/** Why the walk stopped, as a `not_walked` gap row says it. */
function stopText(coverage: Coverage | undefined): string {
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
export function assembleBaseline(collected: Collected): Baseline {
	const members = familyMembers(collected.family, collected.publication);
	const offices: string[] = [];
	const requestedOffice = officeOf(collected.publication);
	if (members.some((m) => m.office === requestedOffice)) {
		offices.push(requestedOffice);
	}
	for (const member of members) {
		if (!offices.includes(member.office)) {
			offices.push(member.office);
		}
	}

	const rows = new Map<string, CitedDocument>();
	const membersWalked: MemberWalked[] = [];
	const gaps: Gap[] = [];
	const read = collected.walked ? new Set(collected.walked) : null;

	for (const member of members) {
		if (read && !read.has(member.representative)) {
			const coverage = collected.coverage;
			gaps.push({
				office: member.office,
				member: member.representative,
				source: SOURCE_OPS,
				reason: 'not_walked',
				message:
					`not read: ${stopText(coverage)} after ${coverage?.membersWalked ?? read.size} of ` +
					`${coverage?.membersTotal ?? members.length} family members (${member.representative})`,
			});
			continue;
		}
		const publications = member.publications.map((number) =>
			readPublication(number, collected.biblio[number], member.office, rows)
		);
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

		let usptoEnriched: EnrichedRead | undefined;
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

		const walked: MemberWalked = {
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

	const baseline: Baseline = { publication: collected.publication, offices, membersWalked, documents, gaps, dedupe: 'docdb-number' };
	if (collected.coverage) {
		baseline.coverage = collected.coverage;
	}
	return baseline;
}

/** Byte order, as the reference implementation sorts (not locale order). */
function compareStrings(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

function enrichedGapMessage(representative: string, enriched: EnrichedRead, byBudget = false): string {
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

function describeError(error: ReadError | undefined): string {
	if (!error) {
		return '';
	}
	const parts = [error.status === null ? null : String(error.status), error.code].filter((p): p is string => !!p);
	return parts.length ? `: ${parts.join(' ')}` : '';
}

/** 2: any examiner citation; 1: a category but no examiner citation; 0: the rest. */
function examinerRank(document: CitedDocument): number {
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

function readPublication(
	publication: string,
	read: Read | undefined,
	office: string,
	rows: Map<string, CitedDocument>
): PublicationRead {
	const result: PublicationRead = { publication, status: 'no_citation_record', citedCount: 0, examinerCount: 0, applicantCount: 0 };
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
		} else if (citedBy === 'applicant') {
			result.applicantCount++;
		}
		const npl = str(reference, 'npl');
		const docId = str(reference, 'docId');
		const key = docId ? docKey(docId) : npl ? `NPL: ${npl}` : null;
		if (!key) {
			continue;
		}
		const citation: Citation = { source: SOURCE_OPS, citing: publication, citedBy };
		assignIfPresent(citation, 'category', str(reference, 'category'));
		assignIfPresent(citation, 'relevantClaims', str(reference, 'relevantClaims'));
		const pairs = categoryClaimsOf(reference);
		if (pairs.length) {
			citation.categoryClaims = pairs;
		}
		assignIfPresent(citation, 'phase', str(reference, 'phase'));
		const passages = asArray(asRecord(reference)?.relevantPassages).filter((p): p is string => typeof p === 'string');
		if (passages.length) {
			citation.relevantPassages = passages;
		}
		addCitation(rows, key, str(reference, 'kind'), docId ? null : npl, office, citation);
	}
	return result;
}

function categoryClaimsOf(reference: unknown): CategoryClaims[] {
	return asArray(asRecord(reference)?.categoryClaims).flatMap((pair): CategoryClaims[] => {
		const category = str(pair, 'category');
		return category ? [{ category, claims: str(pair, 'claims') }] : [];
	});
}

function assignIfPresent<K extends 'category' | 'relevantClaims' | 'phase' | 'officeActionDate' | 'officeActionType'>(
	citation: Citation,
	key: K,
	value: string | null
): void {
	if (value !== null) {
		citation[key] = value;
	}
}

function readEnriched(
	collected: Collected,
	representative: string,
	office: string,
	rows: Map<string, CitedDocument>
): EnrichedRead {
	const result: EnrichedRead = { applicationNumber: null, status: 'not_resolved', rows: 0, total: null, unidentifiedRows: 0 };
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
		let key: string;
		let npl: string | null = null;
		if (isNpl && citedText) {
			key = `NPL: ${citedText}`;
			npl = citedText;
		} else if (reference) {
			key = docKey(reference);
		} else if (citedText) {
			key = docKey(citedText);
		} else {
			result.unidentifiedRows++;
			continue;
		}
		const citedBy = record?.examinerCited === true ? 'examiner' : record?.applicantCited === true ? 'applicant' : 'unknown';
		const citation: Citation = { source: SOURCE_ENRICHED, citing: application, citedBy };
		assignIfPresent(citation, 'category', str(row, 'category'));
		assignIfPresent(citation, 'relevantClaims', str(row, 'rejectedClaims'));
		assignIfPresent(citation, 'officeActionDate', str(row, 'officeActionDate')?.slice(0, 10) ?? null);
		assignIfPresent(citation, 'officeActionType', str(row, 'officeActionType'));
		addCitation(rows, key, null, npl, office, citation);
	}
	return result;
}

function addCitation(
	rows: Map<string, CitedDocument>,
	key: string,
	kind: string | null,
	npl: string | null,
	office: string,
	citation: Citation
): void {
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
export function docKey(raw: string): string {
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
	} else if (end >= 1 && /[A-Z]/.test(body[end - 1])) {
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
function categoryLabel(citation: Citation, category: string): string {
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
export function cellText(citations: Citation[]): string {
	const labelled: string[] = [];
	const bare: string[] = [];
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

export const EXAMINER_BASELINE_DESCRIPTION =
	'Examiner Baseline — every document cited across a granted patent\'s family, by office; computed, not assembled. ' +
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
export async function attachNplWorks(baseline: Baseline, run: ToolRunner, ctx: ToolContext): Promise<Baseline> {
	await attachNplWorksWithin(baseline, run, ctx);
	return baseline;
}

/**
 * attachNplWorks with a hard limit: lookups that take longer than `withinMs`
 * are abandoned as a whole (nothing half-attached) and every NPL row is
 * `skipped`. True when the records were attached.
 */
async function attachNplWorksWithin(baseline: Baseline, run: ToolRunner, ctx: ToolContext, withinMs?: number): Promise<boolean> {
	const rows = baseline.documents.filter((d) => d.npl);
	const lookups = resolveNplReferences(
		rows.map((d) => d.npl as string),
		async (reference) => (await run('get_npl_work', { reference }, ctx)) as NplResolution
	);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const resolved =
		withinMs === undefined
			? await lookups
			: await Promise.race([
					lookups,
					new Promise<null>((resolve) => {
						timer = setTimeout(() => resolve(null), Math.max(0, withinMs));
					}),
				]).finally(() => clearTimeout(timer));
	if (!resolved) {
		skipNplWorks(baseline);
		return false;
	}
	const { byReference, stats } = resolved;
	for (const row of rows) {
		row.nplWork = byReference.get(row.npl as string) ?? SKIPPED;
	}
	baseline.nplResolution = stats;
	return true;
}

/**
 * No time left for the OpenAlex lookups: every NPL row is `skipped` (the
 * status get_npl_work resolves one by one), and `nplResolution` says so.
 */
export function skipNplWorks(baseline: Baseline): Baseline {
	const rows = baseline.documents.filter((d) => d.npl);
	for (const row of rows) {
		row.nplWork = SKIPPED;
	}
	const references = new Set(rows.map((d) => d.npl as string)).size;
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
export function isTransientFailure(error: ReadError | undefined): boolean {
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
export function hasTransientFailure(baseline: Baseline): boolean {
	if ((baseline.nplResolution?.failed ?? 0) > 0) {
		return true;
	}
	return baseline.membersWalked.some((member) =>
		member.publications.some((p) => p.status === 'read_failed' && isTransientFailure(p.error)) ||
		(member.usptoEnriched !== undefined &&
			(member.usptoEnriched.status === 'read_failed' || member.usptoEnriched.error !== undefined) &&
			isTransientFailure(member.usptoEnriched.error))
	);
}

/**
 * The first `limit` matrix rows (examiner-cited first), with the whole
 * matrix's size beside them. Never mutates `baseline`.
 */
export function limitDocuments(baseline: Baseline, limit: number): Baseline {
	return {
		...baseline,
		documents: baseline.documents.slice(0, limit),
		documentsTotal: baseline.documents.length,
		documentsReturned: Math.min(limit, baseline.documents.length),
	};
}

export interface AnswerLimits {
	limit: number;
	membersLimit: number;
	gapsLimit: number;
}

/** 0: a gap of the requested member; 1: a read gap; 2: `capped`; 3: `not_walked` (the summary counts those). */
function gapRank(gap: Gap, requested: string | undefined): number {
	if (gap.member === requested) {
		return 0;
	}
	return gap.reason === 'not_walked' ? 3 : gap.reason === 'capped' ? 2 : 1;
}

/** Every gap row counted by reason and source, in first-seen order. */
export function summarizeGaps(gaps: Gap[]): GapSummary[] {
	const groups = new Map<string, GapSummary>();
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
export function limitAnswer(baseline: Baseline, limits: AnswerLimits): Baseline {
	const requested = baseline.membersWalked.find(
		(m) => m.representativePublication === baseline.publication || m.publications.some((p) => p.publication === baseline.publication)
	);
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
export function examinerBaselineTool(run: ToolRunner): ToolDefinition {
	return tool({
		name: 'examiner_baseline',
		annotations: { title: 'Examiner Baseline' },
		access: 'epoOps',
		description: EXAMINER_BASELINE_DESCRIPTION,
		input: z.object({
			publication: flexibleId(2).describe(
				'Publication number of a family member with its kind, e.g. EP2110298B1 or US7722129B2. The whole INPADOC family is walked.'
			),
			limit: lenientNumber(z
				.number()
				.int()
				.min(1)
				.max(EXAMINER_BASELINE_MAX_LIMIT)
				.default(EXAMINER_BASELINE_DEFAULT_LIMIT)
				.describe(
					`Matrix rows to return, examiner-cited first (default ${EXAMINER_BASELINE_DEFAULT_LIMIT}, max ${EXAMINER_BASELINE_MAX_LIMIT}). ` +
						'`documentsTotal` gives the size of the whole matrix; ask again with a higher limit only when the rest is needed.'
				)),
			members_limit: lenientNumber(z
				.number()
				.int()
				.min(1)
				.max(EXAMINER_BASELINE_MAX_LIMIT)
				.default(EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT)
				.describe(
					`Entries of \`membersWalked[]\` to return, the requested member first (default ${EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT}, max ${EXAMINER_BASELINE_MAX_LIMIT}). ` +
						'`membersWalkedTotal` gives the number of members read.'
				)),
			gaps_limit: lenientNumber(z
				.number()
				.int()
				.min(1)
				.max(EXAMINER_BASELINE_MAX_LIMIT)
				.default(EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT)
				.describe(
					`Rows of \`gaps[]\` to return (default ${EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT}, max ${EXAMINER_BASELINE_MAX_LIMIT}). ` +
						'`gapsTotal` gives the number of gap rows and `gapSummary` counts all of them by reason, source and office.'
				)),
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
			const limits: AnswerLimits = { limit: input.limit, membersLimit: input.members_limit, gapsLimit: input.gaps_limit };
			const cached = await cache?.get<Baseline>(cacheKey);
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
			if (
				!hasTransientFailure(baseline) &&
				baseline.coverage?.complete !== false &&
				baseline.coverage?.dataBudget === undefined &&
				nplRead
			) {
				await cache?.set(cacheKey, structuredClone(baseline), BASELINE_TTL);
			}
			return limitAnswer(baseline, limits);
		},
	});
}
