import type { ConnectorContext } from './context.js';
import type { UsClaimsCoverage, UsClaimsMiss } from './host.js';
import { FAMILY_MEMBER_WORKAROUND } from './office-coverage.js';
import type { ProviderReadResult } from './cached-provider-read.js';
import type { ClaimsResponse, DescriptionData } from './ops/types.js';
/**
 * The family-member workaround as structured data beside the message, so a
 * client acts on a field and never on message text (ADR 0014). On `no_source`
 * only: a configuration gap has no workaround.
 */
export interface FulltextWorkaround {
    tool: typeof FAMILY_MEMBER_WORKAROUND.tool;
    note: string;
}
/** The holding fields a not-held failure carries beside `reason`. */
export type UsClaimsHolding = Partial<UsClaimsCoverage> & Omit<UsClaimsMiss, 'coverage'>;
/**
 * Says that a full-text section came from the WO publication and not from the
 * EP number that was asked for. Add-only: present only on a fallback read.
 */
export interface EuroPctFallback {
    reason: 'euro_pct_fulltext_in_wo';
    requestedDocId: string;
    servedDocId: string;
    note: string;
}
/**
 * `source`, `asOf` and `coveredThrough` are on a US answer only, when the host's
 * US claims source says what it covers (additive): the source, its edition, and
 * the publication date its US claims are covered through.
 */
export type RoutedClaims = ClaimsResponse & {
    fallback?: EuroPctFallback;
} & Partial<UsClaimsCoverage>;
export type RoutedDescription = DescriptionData & {
    fallback?: EuroPctFallback;
};
/**
 * Claims text for any publication number, routed by the office-coverage
 * table: EPO OPS for its offices (a pre-grant Euro-PCT EP falls back to its WO
 * publication), BigQuery for its offices, a clean unavailable result otherwise.
 */
export declare function getClaimsRouted(ctx: ConnectorContext, docId: string, language?: string): Promise<ProviderReadResult<RoutedClaims>>;
/**
 * Description text for any publication number, routed by the office-coverage
 * table (see getClaimsRouted). The table has no BigQuery row for description:
 * the US full-text table is claims-only (description was ~90% of its size), so
 * a US description is a clean unavailable result, never raw upstream XML.
 */
export declare function getDescriptionRouted(ctx: ConnectorContext, docId: string, language?: string): Promise<ProviderReadResult<RoutedDescription>>;
//# sourceMappingURL=fulltext-router.d.ts.map