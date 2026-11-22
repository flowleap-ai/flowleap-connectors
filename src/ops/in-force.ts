/*---------------------------------------------------------------------------------------------
 *  "In force where" for a granted EP patent, derived from its INPADOC legal events.
 *
 *  The question "in which countries is this EP patent in force today" was asked
 *  in every test run of the hosted MCP server. The legal events that
 *  get_legal_status reads already hold the data (one PG25 lapse event and one
 *  PGFP renewal-fee event per contracting state), but an agent had to read up
 *  to 180 events to get the answer. This module gives the answer as one row
 *  per state.
 *
 *  WHAT THE RESULT IS: a reading of INPADOC legal events. The national offices
 *  send post-grant events to the EPO late, and some offices do not send them
 *  at all. The result can thus be incomplete or late. It is NOT proof that a
 *  right is in force: only the national register of each state is. The result
 *  says so in `caveat`.
 *
 *  THE RULES, in the order they apply:
 *
 *   1. Scope. Only an EP publication gets a summary. Only events of the EP
 *      record are read (`country` EP, or absent).
 *
 *   2. Grant. The patent counts as granted when the legal record lists a B
 *      publication (`grantDate`), or when a post-grant event is present (PG25,
 *      PGFP, a national cease code, an opposition code, a unitary effect
 *      event). Without a grant no state can be in force: `granted` is false
 *      and `states` is empty.
 *
 *   3. States. One row for each designated contracting state (the AK event
 *      with the latest date), each extension/validation state (the AX event
 *      with the latest date, `extension: true`) and each state that a PG25 or
 *      PGFP event names.
 *
 *   4. Revocation. Event 27W (patent revoked) applies to the whole patent:
 *      each state is `revoked`, with the date of the event.
 *
 *   5. Lapse. PG25 with `state` S is a lapse in S. GBPC is a lapse in GB (the
 *      code names the state; the event has no `state`). The lapse date is
 *      `effectiveDate`, else `eventDate`. The newest lapse is used. If a
 *      renewal fee for S was paid AFTER the lapse date, the events disagree
 *      (a restoration, or a late record): the state is `unknown` with reason
 *      `fee_paid_after_lapse`, and both dates are given.
 *
 *   6. Expiry. An EP patent has a term of 20 years from the filing date
 *      (Art. 63 EPC). When that date is in the past, each state that did not
 *      lapse before is `expired` with the computed date. An SPC and a term
 *      extension are not in the legal events and are not considered.
 *
 *   7. Renewal. PGFP with `state` S is a renewal fee paid in S. The newest
 *      one gives `lastRenewalDate` (`paymentDate`, else `eventDate`) and
 *      `lastRenewalYear`. A state with a renewal and no lapse is `in_force`
 *      when the renewal is current: fee year N pays for the patent year that
 *      ends N years after the filing date, and the record is accepted as
 *      current until 12 months after that date (6 months is the legal period
 *      for a late payment; the rest is for the late record). Without a filing
 *      date or a fee year, the renewal is current for 30 months after its
 *      date. A renewal that is not current makes the state `unknown` with
 *      reason `last_renewal_old`.
 *
 *   8. No event. A state with no lapse and no renewal is unknown: the events
 *      do not say. This is not `in_force`: many national offices do not
 *      report a patent that was never validated (measured on EP2110298:
 *      35 designated and 3 extension states, events for 8). These states have
 *      no row in `states`: they are the list `statesWithoutEvents`, and
 *      `counts.unknown` includes them. One row for each of them was 2 KB of
 *      the same three fields.
 *
 *   9. Unitary effect. An event whose text contains "UNITARY EFFECT" is read
 *      by its text, because the codes were not verified against a live record:
 *      "REQUEST" is a request, "REGISTERED" a registration, a text with
 *      "LAPSE" or "CEASE" a lapse, and an event with a fee year a renewal.
 *      The states the registration lists get `unitary: true`, and the unitary
 *      renewal and lapse apply to them by rules 5 and 7. A unitary state with
 *      no such event is `unknown` with reason `unitary_effect_no_renewal_recorded`.
 *
 *  Pure: no I/O, and `today` is an input. It runs AFTER the cache read (the
 *  status depends on the date of the call), so it is never in a cached payload.
 *--------------------------------------------------------------------------------------------*/

import type { LegalEvent } from './types.js';

export type InForceStatus = 'in_force' | 'lapsed' | 'expired' | 'revoked' | 'unknown';

export type InForceUnknownReason =
	| 'last_renewal_old'
	| 'fee_paid_after_lapse'
	| 'unitary_effect_no_renewal_recorded';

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
	unitaryEffect?: { status: 'requested' | 'registered'; date: string; states?: string[] };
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

export const IN_FORCE_CAVEAT =
	'Derived from INPADOC legal events. National offices report lapses and renewal fees late, and some do not report them: ' +
	'the result can be incomplete or late. It is not proof that a right is in force. `unknown` and `statesWithoutEvents` mean that ' +
	'the events do not say: not lapsed, and not in force. Before a freedom-to-operate or validity conclusion, check the national register of each state.';

export const NOT_GRANTED_NOTE =
	'The legal events show no grant for this publication. A right can be in force in a state only after grant.';

/** Lapse in a contracting state, announced by the national office. */
const LAPSE_CODE = 'PG25';
/** Annual fee paid to a national office. */
const RENEWAL_CODE = 'PGFP';
/** National cease codes that name the state in the code and carry no `state` field. */
const NATIONAL_CEASE_CODES: Readonly<Record<string, string>> = { GBPC: 'GB' };
/** Patent revoked (opposition outcome). */
const REVOKED_CODE = '27W';
/** EP opposition codes and what each says. The later entry wins when more than one is present. */
const OPPOSITION_CODES: ReadonlyArray<[code: string, reading: OppositionReading]> = [
	['26N', 'no_opposition_filed'],
	['26', 'filed'],
	['27O', 'rejected'],
	['27A', 'maintained_amended'],
	[REVOKED_CODE, 'revoked'],
];

const TERM_YEARS = 20;
/** Months after the end of the paid patent year in which the renewal record still counts as current. */
const RENEWAL_CURRENT_MONTHS = 12;
/** Months a renewal counts as current when the paid patent year cannot be computed. */
const RENEWAL_CURRENT_MONTHS_WITHOUT_YEAR = 30;

type Event = LegalEvent & { eventDate?: string };

/** `YYYYMMDD` or `YYYY-MM-DD` to `YYYY-MM-DD`; anything else to undefined. */
function isoDate(value: string | null | undefined): string | undefined {
	const digits = (value ?? '').replace(/\D/g, '');
	return digits.length === 8 ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}` : undefined;
}

/** An ISO date moved by years and months (UTC; 29 February goes to 1 March in a common year). */
function shiftDate(date: string, years: number, months = 0): string {
	const [year, month, day] = date.split('-').map(Number);
	return new Date(Date.UTC(year + years, month - 1 + months, day)).toISOString().slice(0, 10);
}

/** The date an event occurred: the gazette date, else the record date. */
function occurredOn(event: Event): string | undefined {
	return isoDate(event.eventDate) ?? isoDate(event.gazette?.date) ?? isoDate(event.date);
}

function isUnitaryEvent(event: Event): boolean {
	return /UNITARY EFFECT/i.test(event.text ?? '');
}

interface Lapse {
	date: string;
	code: string;
}
interface Renewal {
	date: string;
	feeYear?: number;
}

const newer = <T extends { date: string }>(current: T | undefined, candidate: T): T =>
	!current || candidate.date > current.date ? candidate : current;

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
export function deriveInForceSummary(input: InForceInput): InForceSummary | undefined {
	if (!/^EP/i.test(input.docId.trim())) return undefined;

	const today = (input.today ?? new Date()).toISOString().slice(0, 10);
	const events = input.events.filter((event) => !event.country || event.country.toUpperCase() === 'EP');
	const filingDate = isoDate(input.filingDate);
	const grantDate = isoDate(input.grantDate);
	const expiryDate = filingDate ? shiftDate(filingDate, TERM_YEARS) : undefined;

	const lapses = new Map<string, Lapse>();
	const renewals = new Map<string, Renewal>();
	let revoked: Lapse | undefined;
	let opposition: OppositionReading = 'none_recorded';
	let unitaryEffect: InForceSummary['unitaryEffect'];
	let unitaryLapse: Lapse | undefined;
	let unitaryRenewal: Renewal | undefined;
	let postGrantEvent = false;

	const oppositionRank = (reading: OppositionReading) => OPPOSITION_CODES.findIndex(([, value]) => value === reading);

	for (const event of events) {
		const code = event.code.trim().toUpperCase();
		const occurred = occurredOn(event);
		const state = event.state?.toUpperCase();

		const reading = OPPOSITION_CODES.find(([oppositionCode]) => oppositionCode === code)?.[1];
		if (reading) {
			postGrantEvent = true;
			if (oppositionRank(reading) > oppositionRank(opposition)) opposition = reading;
			if (code === REVOKED_CODE && occurred) {
				revoked = newer(revoked, { date: isoDate(event.effectiveDate) ?? occurred, code });
			}
			continue;
		}

		if (isUnitaryEvent(event)) {
			postGrantEvent = true;
			const text = event.text ?? '';
			if (event.feeYear !== undefined) {
				const date = isoDate(event.paymentDate) ?? occurred;
				if (date) unitaryRenewal = newer(unitaryRenewal, { date, feeYear: event.feeYear });
			} else if (/LAPSE|CEASE/i.test(text)) {
				const date = isoDate(event.effectiveDate) ?? occurred;
				if (date) unitaryLapse = newer(unitaryLapse, { date, code });
			} else if (occurred) {
				const status = /REQUEST/i.test(text) ? 'requested' : /REGISTERED/i.test(text) ? 'registered' : undefined;
				// A registration is not replaced by the request that came before it.
				if (status && (status === 'registered' || unitaryEffect?.status !== 'registered')) {
					unitaryEffect = {
						status,
						date: isoDate(event.effectiveDate) ?? occurred,
						...(event.designatedStates?.length ? { states: event.designatedStates } : {}),
					};
				}
			}
			continue;
		}

		const lapseState = code === LAPSE_CODE ? state : NATIONAL_CEASE_CODES[code];
		if (lapseState) {
			postGrantEvent = true;
			const date = isoDate(event.effectiveDate) ?? occurred;
			if (date) lapses.set(lapseState, newer(lapses.get(lapseState), { date, code }));
			continue;
		}

		if (code === RENEWAL_CODE && state) {
			postGrantEvent = true;
			const date = isoDate(event.paymentDate) ?? occurred;
			if (date) renewals.set(state, newer(renewals.get(state), { date, feeYear: event.feeYear }));
		}
	}

	const granted = Boolean(grantDate) || postGrantEvent;
	const base = {
		derivedFrom: 'inpadoc_legal_events' as const,
		computedFor: today,
		granted,
		...(grantDate ? { grantDate } : {}),
		...(filingDate ? { filingDate } : {}),
		...(expiryDate ? { expiryDate } : {}),
		opposition,
		...(unitaryEffect ? { unitaryEffect } : {}),
	};
	if (!granted) {
		return { ...base, counts: {}, inForce: [], states: [], statesWithoutEvents: [], caveat: `${NOT_GRANTED_NOTE} ${IN_FORCE_CAVEAT}` };
	}

	const unitaryStates = new Set(unitaryEffect?.status === 'registered' ? unitaryEffect.states ?? [] : []);
	const extension = new Set(input.extensionStates.map((state) => state.toUpperCase()));
	const order: string[] = [];
	for (const state of [...input.designatedStates, ...input.extensionStates, ...lapses.keys(), ...renewals.keys()]) {
		const code = state.toUpperCase();
		if (!order.includes(code)) order.push(code);
	}

	const renewalIsCurrent = (renewal: Renewal): boolean => {
		const currentUntil =
			filingDate && renewal.feeYear !== undefined
				? shiftDate(filingDate, renewal.feeYear, RENEWAL_CURRENT_MONTHS)
				: shiftDate(renewal.date, 0, RENEWAL_CURRENT_MONTHS_WITHOUT_YEAR);
		return today <= currentUntil;
	};

	/** The row of one state, or undefined for a state that no event says anything about (rule 8). */
	const stateRow = (state: string): InForceStateRow | undefined => {
		const unitary = unitaryStates.has(state);
		const lapse = lapses.get(state) ?? (unitary ? unitaryLapse : undefined);
		const renewal = renewals.get(state) ?? (unitary ? unitaryRenewal : undefined);
		const marks = {
			...(renewal ? { lastRenewalDate: renewal.date } : {}),
			...(renewal?.feeYear !== undefined ? { lastRenewalYear: renewal.feeYear } : {}),
			...(extension.has(state) ? { extension: true as const } : {}),
			...(unitary ? { unitary: true as const } : {}),
		};
		if (revoked) return { state, status: 'revoked', date: revoked.date, code: revoked.code, ...marks };
		if (lapse) {
			if (renewal && renewal.date > lapse.date) {
				return { state, status: 'unknown', reason: 'fee_paid_after_lapse', date: lapse.date, code: lapse.code, ...marks };
			}
			return { state, status: 'lapsed', date: lapse.date, code: lapse.code, ...marks };
		}
		if (expiryDate && today > expiryDate) return { state, status: 'expired', date: expiryDate, ...marks };
		if (renewal) {
			return renewalIsCurrent(renewal)
				? { state, status: 'in_force', ...marks }
				: { state, status: 'unknown', reason: 'last_renewal_old', ...marks };
		}
		if (unitary) return { state, status: 'unknown', reason: 'unitary_effect_no_renewal_recorded', ...marks };
		return undefined;
	};

	const states: InForceStateRow[] = [];
	const statesWithoutEvents: string[] = [];
	for (const state of order) {
		const entry = stateRow(state);
		if (entry) states.push(entry);
		else statesWithoutEvents.push(state);
	}

	const counts: Partial<Record<InForceStatus, number>> = {};
	for (const row of states) counts[row.status] = (counts[row.status] ?? 0) + 1;
	if (statesWithoutEvents.length > 0) counts.unknown = (counts.unknown ?? 0) + statesWithoutEvents.length;

	return {
		...base,
		counts,
		inForce: states.filter((row) => row.status === 'in_force').map((row) => row.state),
		states,
		statesWithoutEvents,
		caveat: IN_FORCE_CAVEAT,
	};
}
