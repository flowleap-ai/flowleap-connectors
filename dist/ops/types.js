/*---------------------------------------------------------------------------------------------
 *  EPO OPS API Type Definitions
 *
 *  TypeScript types for all EPO OPS API responses.
 *  These types ensure type safety and serve as documentation for the API contract.
 *--------------------------------------------------------------------------------------------*/
/**
 * The shape of everything the EPO document module puts on the wire, as a
 * number that rides in every OPS cache key (#433). Bumping it makes every
 * entry written under the old shape unreachable in BOTH cache tiers at once
 * — no flush, no restart, no deploy-time step anyone can forget.
 *
 * BUMP IT IN THE SAME COMMIT as any change to what an OPS read returns: a
 * field added, removed or renamed; the meaning or format of a value changed
 * (#431 turned DOCDB application numbers into publication numbers in
 * `extractFamilyMembers`); a section appearing or disappearing. A change to
 * WHICH documents come back, or to a TTL, is not a shape change.
 *
 * Why it is not optional: OPS entries live 12 hours to 7 days
 * (`EPO_CACHE_TTL_SECONDS`), and #431 shipped correct and kept serving the
 * pre-fix family shape for the full 24-hour family TTL to anyone who had
 * asked that question before the deploy. The symptom — a green deploy that
 * still answers wrongly — is indistinguishable from a failed one, and the two
 * were told apart only by finding a document that happened to be cold.
 *
 * Why module-wide rather than per-datum: OPS extractors are shared, so a
 * shape change crosses datums (`extractCitedReference` feeds biblio AND
 * citations; the legal-event walkers feed legal AND family-legal), and a
 * per-datum table invites bumping one and missing its sibling. The cost is
 * accepted knowingly: a bump cold-starts every EPO read, including the 7-day
 * figure binaries and the heavy claims/description fetches, against paid EPO
 * quota. A datum that cannot afford that keeps the finer lever the module
 * already uses — a `-vN` suffix in its own datum string
 * (`publication-v5:claims`, `legal-v4`). Those suffixes are why some datums
 * survived earlier shape changes and `family`, which never had one, did not.
 *
 * The OPS counterpart of GRAPH_RESPONSE_SHAPE_VERSION
 * (`lib/patstat-graph/types.ts`), deliberately the same mechanism so the two
 * paths do not diverge again.
 *
 * Initial value 1 (#433). The key format changed with it, so shipping the
 * mechanism cleared the #431 residue the issue was filed over.
 *
 * 2 — #432: every priority claim in the biblio read gained
 * `epodocApplication`, `docdbApplication`, `originalApplication` and `kind`,
 * and `dates.priority` stopped coming back empty. The first bump of this
 * constant, and the one that shows what it is for: without it, every
 * bibliography cached between #434's deploy and #432's would keep serving the
 * empty list for the full 24-hour biblio TTL, so the fix would look like it
 * had not shipped on exactly the documents anyone had already looked at.
 *
 * 3 — #451: the INPADOC family read (`family` datum) gained
 * `representatives`, the per-member representative publication, and the
 * simple-family read now READS that key off the cached extended payload to
 * name a representative for each row it returns. That second half is what
 * makes the bump load-bearing rather than tidy: without it, every family
 * cached before the deploy answers the probe with `representatives:
 * undefined`, and the simple read silently serves no representatives for the
 * full 24-hour family TTL — on exactly the documents anyone had already asked
 * about. #450's coverage block deliberately did NOT bump this, because it
 * composed outside the cache from two artifacts that did not change; that
 * reasoning (recorded in `tools/family-coverage.ts`) ends here, as it said it
 * would.
 *
 * 4 — #455: the family read's `members` list stopped deduplicating on
 * country+number, which had been discarding every republication of a document
 * number and therefore, usually, the GRANT — EP2110298B1 was absent from the
 * member list of its own family. Two things make the bump load-bearing rather
 * than tidy, and both are the kind that would otherwise look like a failed
 * deploy:
 *
 *   - It is a VALUES change on the cached artifact (rows reappear), not a
 *     field addition, so nothing about a warm entry looks stale. A family
 *     cached before the deploy keeps serving the list with the grant missing
 *     for the full 24-hour family TTL, on exactly the documents anyone had
 *     already asked about.
 *   - The simple-family read's `extendedFamily` coverage block (#450) is
 *     computed from this cached `members` list, so a warm entry also
 *     under-reports what the simple family omits — by 16 publications on
 *     EP2170959B1 — and that block is the thing telling an agent it is holding
 *     the narrow answer.
 *
 * `memberCount` and `recordCount` were added in the same commit and would have
 * required the bump on their own. GRAPH_RESPONSE_SHAPE_VERSION is deliberately
 * NOT touched: nothing in the graph response moved, and its TTL is a year.
 *
 * 5 — #548: every cited reference in the biblio read (`citedReferences`)
 * gained `categoryClaims`, each search-report category paired with its own
 * claim list. A field addition on a cached artifact: without the bump, every
 * bibliography cached before the deploy serves no pairs for the full biblio
 * TTL, and the examiner_baseline cells built from it keep the combined `X,A`
 * label on exactly the documents anyone had already read.
 *
 * 6 — #572 follow-up: the register biblio read changed what it returns.
 * `opponents` come from the current opposition block only, with the real
 * `filingDate` and a new `status`; `representatives` follow the change date,
 * so the current block is served and not the last published one;
 * `representativesChangeDate` is new; `dates` read the EP references instead
 * of null. The read had no caller before #572 (2026-10-11 06:40Z), so the
 * entries at risk are the ones written since; the rule is the same.
 *
 * 7 — #575 (2026-10-11): the claims splitter recognizes the printed claims headings (Ansprüche,
 * Claims, Revendications, …) beside the Japanese one and reads line starts
 * behind them, so a text-only WO whose paragraphs break at pages now serves
 * numbered claims where it served one unsegmented block. A cached block for
 * such a document would otherwise stay unaddressable for the claims TTL.
 *
 * 8 — #583 (2026-10-15): the register reads (`register-biblio`, and each row
 * of `register-search`) collect `opponents` across every opposition block,
 * not the current block only, and add `oppositionOutcome`. A VALUES change
 * on a cached artifact: an opposed patent whose current block is the
 * decision (EP3414489, "Opposition rejected") was cached with no opponent
 * and would keep answering none for the register TTL.
 */
export const OPS_RESPONSE_SHAPE_VERSION = 8;
// ============================================================================
// Cache Types
// ============================================================================
export const OPS_CACHE_TTL = {
    SEARCH: 21600, // 6 hours
    BIBLIO: 86400, // 24 hours
    ABSTRACT: 86400, // 24 hours
    FULLTEXT: 86400, // 24 hours
    FAMILY: 86400, // 24 hours
    LEGAL: 43200, // 12 hours
    CLASSIFICATION: 604800, // 7 days
    NUMBER_CONVERT: 604800, // 7 days
    FIGURES_METADATA: 86400, // 24 hours - figure availability rarely changes
    FIGURES_BINARY: 604800, // 7 days - images never change
    EQUIVALENTS: 86400, // 24 hours
    REGISTER_BIBLIO: 86400, // 24 hours
    REGISTER_EVENTS: 43200, // 12 hours
    REGISTER_PROCEDURAL: 43200, // 12 hours
    REGISTER_UPP: 86400, // 24 hours
    FAMILY_BIBLIO: 86400, // 24 hours
    FAMILY_LEGAL: 43200, // 12 hours
};
//# sourceMappingURL=types.js.map