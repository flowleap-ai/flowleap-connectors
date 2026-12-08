/**
 * USPTO ODP — EPO OPS enrichment fan-out
 *
 * For each ODP application record that resolves to a granted patent number,
 * fetches the requested fields from EPO OPS and attaches them under the
 * `epoEnrichment` block. See ADR 0002 for the source-provenance rationale.
 *
 * Cost model (per record, after cache):
 *   abstract, ipc   → 1 biblio call
 *   family          → 1 family call
 *   legal           → 1 legal-status call
 *   claims          → 1 claims call (largest payload)
 *
 * Per-record EPO failures are recorded in `epoEnrichment.errors[]` and never
 * fail the search; pre-grant applications without a `patentNumber` are skipped.
 *
 * Every datum rides the EPO document module's hybrid memory+Redis cache
 * (#95/#98) — the same entries the ops routes populate, so an enrichment
 * lookup after a route lookup of the same document makes no second upstream
 * call. Enrichment holds no private cache entries of its own.
 */
import type { ConnectorContext } from '../context.js';
import type { EquivalentsFamilyData } from '../ops/types.js';
import type { ODPApplicationRecord } from './patent-search.js';
/** Legal event entry in the shape enrichment has always emitted. */
interface EnrichmentLegalEvent {
    date?: string;
    code?: string;
    description?: string;
    country?: string;
}
export type EnrichmentKey = 'abstract' | 'claims' | 'family' | 'legal' | 'ipc';
export interface EpoEnrichment {
    abstract?: string;
    claims?: string[];
    family?: EquivalentsFamilyData['familyMembers'];
    legal?: EnrichmentLegalEvent[];
    ipc?: string[];
    errors?: EnrichmentKey[];
}
/**
 * Parse and normalise the user-supplied `enrich` field. Accepts an array of
 * known keys; silently drops unknown values; returns null for absent/empty.
 */
export declare function parseEnrichKeys(raw: unknown): Set<EnrichmentKey> | null;
/**
 * Mutate `records` in place, attaching `epoEnrichment` to each record that
 * resolves to a granted patent. Pre-grant applications (no patentNumber) are
 * skipped silently. Per-record EPO failures are recorded but do not throw.
 */
export declare function enrichRecords(ctx: ConnectorContext, records: ODPApplicationRecord[], keys: Set<EnrichmentKey>): Promise<void>;
export {};
//# sourceMappingURL=enrichment.d.ts.map