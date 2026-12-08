import type { PatentOffice } from '../host.js';
import { type NplResolutionStats, type NplWorkSummary } from '../npl-resolve/index.js';
import type { ToolContext, ToolDefinition } from './definition.js';
declare const SOURCE_OPS = "ops_biblio";
declare const SOURCE_ENRICHED = "uspto_enriched";
/**
 * Version of the Baseline response shape, in the cache key. Bump it in the same
 * commit as any change to what `assembleBaseline` returns, or a warm entry keeps
 * serving the old shape for the full TTL (the #433 lesson). The key also carries
 * OPS_RESPONSE_SHAPE_VERSION, so an OPS shape bump cold-starts this tool too.
 */
export declare const EXAMINER_BASELINE_SHAPE_VERSION = 5;
/**
 * How long the walk may start new reads, in ms. A read already started may
 * finish for EXAMINER_BASELINE_GRACE_MS more; then it is abandoned. 20 s plus
 * the grace stays inside the flowleap CLI's default 30 s timeout and the usual
 * MCP client wait.
 */
export declare const EXAMINER_BASELINE_BUDGET_MS = 20000;
/**
 * The hard deadline: how long after the budget a read in flight may still
 * answer, in ms. After it the read is abandoned (its member is `not_walked`)
 * and the call answers. Measured before this limit: a 20 s budget answered in
 * 24.6 s on the CRISPR family, and a slow office could hold it much longer.
 * The abandoned read still runs to its own client deadline in the background
 * and fills the cache; it can still spend one budget call.
 */
export declare const EXAMINER_BASELINE_GRACE_MS = 3000;
/**
 * One call spends at most this fraction of the daily live data budget of an
 * office (ADR 0026: 300 calls, so 100), see `callShare`.
 */
export declare const EXAMINER_BASELINE_BUDGET_DIVISOR = 3;
/**
 * Matrix rows returned by default. The full matrix of a large family is
 * megabytes (the CRISPR family: 5,126 rows, 3.5 MB), far more than a chat
 * context takes; rows come examiner-cited first, so the first rows are the
 * ones that matter.
 */
export declare const EXAMINER_BASELINE_DEFAULT_LIMIT = 50;
export declare const EXAMINER_BASELINE_MAX_LIMIT = 1000;
/**
 * Members and gap rows returned by default. The CRISPR family answered 107 KB
 * of `membersWalked[]` and 41 KB of `gaps[]`; the totals and `gapSummary` say
 * what the short lists leave out.
 */
export declare const EXAMINER_BASELINE_DEFAULT_MEMBERS_LIMIT = 25;
export declare const EXAMINER_BASELINE_DEFAULT_GAPS_LIMIT = 25;
/**
 * US grants per call whose USPTO enriched citations are read (two ODP reads
 * each: the grant, then the citations). ODP allows 60 reads a minute per key,
 * and the House key is shared by every user: the 90 US grants of the CRISPR
 * family tripped the ODP backoff for everyone (2026-11-21). The requested
 * member is walked first, so its grant is always inside the cap.
 */
export declare const EXAMINER_BASELINE_US_ENRICHED_CAP = 10;
type Json = Record<string, unknown>;
/** Run one sibling tool in process: input validated by its own schema, handler called directly. */
export type ToolRunner = (name: string, input: Json, ctx: ToolContext) => Promise<unknown>;
export interface ReadError {
    status: number | null;
    code: string | null;
    message: string | null;
}
/** One tool answer as the walk keeps it: the data, or a failure recorded as a gap. */
export type Read = {
    ok: true;
    data: unknown;
} | {
    ok: false;
    error: ReadError;
};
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
 * The budgeted reads one call may make on an office: a third of the daily
 * budget (EXAMINER_BASELINE_BUDGET_DIVISOR), and never more than half of what
 * was left when the call started. So one large family cannot spend the user's
 * day (300 a day: at most 100 per call), and a call never takes a low budget
 * to zero by itself. At least 1, so a read is tried and a spent budget answers
 * its own typed error.
 */
export declare function callShare(budget: {
    remaining: number;
    cap: number;
}): number;
/**
 * The I/O half of the tool. The family read is the walk itself: its failure
 * fails the call. Members are read MEMBER_CONCURRENCY at a time; no new read
 * starts after `budgetMs` (the clock is the host's), and a read still in
 * flight `graceMs` later is abandoned.
 */
export declare function collectBaseline(publication: string, run: ToolRunner, ctx: ToolContext, budgetMs?: number, graceMs?: number): Promise<Collected>;
/** One family member (one application) as the walk sees it. */
export interface FamilyMember {
    office: string;
    /** DOCDB application value from the family read. A label only, never a filing number. */
    docdbApplication: string | null;
    representative: string;
    publications: string[];
}
/**
 * The members of a `get_family` answer, from its `representatives` block (one
 * entry per application). An answer without that block falls back to one member
 * per distinct publication row, so nothing is dropped.
 */
export declare function familyMembers(family: unknown, requested: string): FamilyMember[];
/**
 * The bare patent number of a US grant publication (`US7722129B2` → `7722129`),
 * the input `get_us_grant` takes. Null for anything that is not a US utility
 * grant (B1/B2): only a grant resolves this way.
 */
export declare function usGrantNumber(publication: string): string | null;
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
/** Build the Baseline from the raw answers. Pure: no I/O, no model. */
export declare function assembleBaseline(collected: Collected): Baseline;
/**
 * The dedupe key of a cited patent document: country + number, uppercase,
 * punctuation and kind code removed, so OPS's `US2007052285` and USPTO's
 * `US 2007/0052285` (or `US20070052285`) meet on one row.
 */
export declare function docKey(raw: string): string;
/**
 * The cell text for one office: each distinct citation as category plus cited
 * claims, the citing side named when it is not the examiner. A bare `applicant`
 * (or `examiner`) appears only when no citation of the document in that office
 * carries a category.
 */
export declare function cellText(citations: Citation[]): string;
export declare const EXAMINER_BASELINE_DESCRIPTION: string;
/**
 * Give every NPL row its OpenAlex record, through the get_npl_work handler (the
 * same cache and matching as the tool). A failed lookup stays on its row as
 * `lookup_failed`; it never fails the Baseline. Mutates and returns `baseline`.
 */
export declare function attachNplWorks(baseline: Baseline, run: ToolRunner, ctx: ToolContext): Promise<Baseline>;
/**
 * No time left for the OpenAlex lookups: every NPL row is `skipped` (the
 * status get_npl_work resolves one by one), and `nplResolution` says so.
 */
export declare function skipNplWorks(baseline: Baseline): Baseline;
/**
 * A failure that can go away on a later call: no status (a read that never
 * answered), a timeout (408), a rate limit or a spent budget (429), an
 * office-side fault (5xx). Any other 4xx is permanent: the office answers the
 * same every time (a 404, or the 422 of a number such as SG10201707569YA), so
 * it is a stable gap row.
 */
export declare function isTransientFailure(error: ReadError | undefined): boolean;
/**
 * True when a read behind the Baseline failed in a way a later call can mend
 * (a biblio, grant, enriched or NPL read). Such a Baseline is not cached. A
 * permanent failure does not count: it would keep its family out of the cache
 * for ever.
 */
export declare function hasTransientFailure(baseline: Baseline): boolean;
/**
 * The first `limit` matrix rows (examiner-cited first), with the whole
 * matrix's size beside them. Never mutates `baseline`.
 */
export declare function limitDocuments(baseline: Baseline, limit: number): Baseline;
export interface AnswerLimits {
    limit: number;
    membersLimit: number;
    gapsLimit: number;
}
/** Every gap row counted by reason and source, in first-seen order. */
export declare function summarizeGaps(gaps: Gap[]): GapSummary[];
/**
 * The answer: the first `limit` matrix rows, the first `membersLimit` members
 * (the requested one first) and the first `gapsLimit` gap rows (the most
 * specific first), each list with its total, and `gapSummary` over every gap.
 * The cache keeps the whole Baseline, so a higher limit costs no second walk
 * of a complete Baseline. Never mutates `baseline`.
 */
export declare function limitAnswer(baseline: Baseline, limits: AnswerLimits): Baseline;
/**
 * The tool, bound to a runner over the office tools' own handlers. One call
 * fans out to many upstream reads (a biblio per family publication, a grant
 * and an enriched read per US grant: ten for a small family, hundreds for a
 * large one), so a host that rate-limits per tool gives it a lower limit (the
 * backend: 10 per minute).
 */
export declare function examinerBaselineTool(run: ToolRunner): ToolDefinition;
export {};
//# sourceMappingURL=examiner-baseline.d.ts.map