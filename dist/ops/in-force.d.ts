import type { LegalEvent } from './types.js';
export type InForceStatus = 'in_force' | 'lapsed' | 'expired' | 'revoked' | 'unknown';
export type InForceUnknownReason = 'last_renewal_old' | 'fee_paid_after_lapse' | 'unitary_effect_no_renewal_recorded';
export type OppositionReading = 'none_recorded' | 'no_opposition_filed' | 'filed' | 'rejected' | 'maintained_amended' | 'revoked';
export interface InForceStateRow {
    /** Two-letter code of the state. */
    state: string;
    status: InForceStatus;
    /** The date of the lapse, the expiry or the revocation. */
    date?: string;
    /** The legal-event code behind `lapsed` or `revoked` (PG25, GBPC, 27W). */
    code?: string;
    /** Why the status is `unknown`. */
    reason?: InForceUnknownReason;
    /** The date of the newest renewal-fee event (PGFP) for the state: the payment date, else the event date. */
    lastRenewalDate?: string;
    /** The fee year of that renewal. */
    lastRenewalYear?: number;
    /** True for an extension/validation state (AX event). */
    extension?: true;
    /** True when the registered unitary effect covers the state. */
    unitary?: true;
}
export interface InForceSummary {
    /** The source of every field: INPADOC legal events, never a national register. */
    derivedFrom: 'inpadoc_legal_events';
    /** The date the statuses are computed for (the date of the call). */
    computedFor: string;
    granted: boolean;
    /** The date of the B publication, when the legal record lists one. */
    grantDate?: string;
    filingDate?: string;
    /** 20 years after the filing date. Without SPC or term extension. */
    expiryDate?: string;
    opposition: OppositionReading;
    unitaryEffect?: {
        status: 'requested' | 'registered';
        date: string;
        states?: string[];
    };
    /** The number of states per status. */
    counts: Partial<Record<InForceStatus, number>>;
    /** The states with status `in_force`. */
    inForce: string[];
    /** One row for each state that an event, the revocation or the expiry gives a status. */
    states: InForceStateRow[];
    /**
     * The designated and extension states with no lapse and no renewal fee in the events.
     * Their status is unknown: the events do not say. Not lapsed, and not in force.
     */
    statesWithoutEvents: string[];
    caveat: string;
}
export declare const IN_FORCE_CAVEAT: string;
export declare const NOT_GRANTED_NOTE = "The legal events show no grant for this publication. A right can be in force in a state only after grant.";
type Event = LegalEvent & {
    eventDate?: string;
};
export interface InForceInput {
    /** The publication number of the request. */
    docId: string;
    events: ReadonlyArray<Event>;
    designatedStates: readonly string[];
    extensionStates: readonly string[];
    filingDate?: string;
    grantDate?: string;
    /** The date the statuses are computed for. Default: now. */
    today?: Date;
}
/**
 * The in-force summary of an EP publication, or undefined for a publication of
 * a different office. The rules are in the header of this file.
 */
export declare function deriveInForceSummary(input: InForceInput): InForceSummary | undefined;
export {};
//# sourceMappingURL=in-force.d.ts.map