/*---------------------------------------------------------------------------------------------
 *  deriveInForceSummary: "in force where" from INPADOC legal events (./in-force.ts).
 *
 *  The first block reads the saved real OPS /legal/publication answer for
 *  EP2110298 (25 events: granted 2014, lapsed in four states at once in 2014
 *  and 2015, renewal fees for DE, FR, GB and NL in 2023, lapses of those four in
 *  2024). The other blocks state one rule each on hand-made events.
 *--------------------------------------------------------------------------------------------*/

import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { beforeAll, describe, expect, it } from 'vitest';
import { extractLegalEvents, extractLegalRecordDates, extractStateCoverage } from './extract.js';
import { deriveInForceSummary, IN_FORCE_CAVEAT, type InForceInput, type InForceSummary } from './in-force.js';
import type { LegalEvent } from './types.js';
import { xmlToJson } from './xml-to-json.js';

const fixturePath = join(dirname(fileURLToPath(import.meta.url)), './__fixtures__/ep2110298-legal.xml');

const TODAY = new Date('2026-11-22T12:00:00Z');

const event = (code: string, date: string, extra: Partial<LegalEvent> = {}): LegalEvent => ({
	code,
	date,
	country: 'EP',
	text: null,
	gazette: { number: null, date },
	...extra,
});
const lapse = (state: string, effectiveDate: string, date = effectiveDate) => event('PG25', date, { state, effectiveDate });
const fee = (state: string, paymentDate: string, feeYear: number) => event('PGFP', paymentDate, { state, paymentDate, feeYear });

const derive = (input: Partial<InForceInput> & { events: LegalEvent[] }): InForceSummary =>
	deriveInForceSummary({
		docId: 'EP3000000B1',
		designatedStates: ['DE', 'FR', 'GB', 'IT'],
		extensionStates: [],
		filingDate: '2015-03-10',
		grantDate: '2019-06-05',
		today: TODAY,
		...input,
	})!;
const row = (summary: InForceSummary, state: string) => summary.states.find((entry) => entry.state === state);

describe('deriveInForceSummary on the real EP2110298 legal record', () => {
	let summary: InForceSummary;
	let dates: { filingDate?: string; grantDate?: string };

	beforeAll(async () => {
		const json = await xmlToJson(readFileSync(fixturePath, 'utf8'));
		const events = extractLegalEvents(json);
		dates = extractLegalRecordDates(json);
		summary = deriveInForceSummary({ docId: 'EP2110298', events, ...extractStateCoverage(events), ...dates, today: TODAY })!;
	});

	it('reads the filing date and the date of the B1 publication from the legal record', () => {
		expect(dates).toEqual({ filingDate: '2009-01-19', grantDate: '2014-08-06' });
	});

	it('states the grant, the 20-year expiry date and what the result is', () => {
		expect(summary).toMatchObject({
			derivedFrom: 'inpadoc_legal_events',
			computedFor: '2026-11-22',
			granted: true,
			grantDate: '2014-08-06',
			filingDate: '2009-01-19',
			expiryDate: '2029-01-19',
			opposition: 'none_recorded',
			caveat: IN_FORCE_CAVEAT,
		});
		expect(summary.caveat).toContain('not proof that a right is in force');
	});

	it('a state with a PG25 lapse is lapsed, with the effective date, the code and the newest renewal fee', () => {
		expect(row(summary, 'DE')).toEqual({
			state: 'DE',
			status: 'lapsed',
			date: '2024-08-01',
			code: 'PG25',
			lastRenewalDate: '2022-11-30',
			lastRenewalYear: 15,
		});
		expect(row(summary, 'PT')).toEqual({ state: 'PT', status: 'lapsed', date: '2014-12-09', code: 'PG25' });
	});

	it('GB has PG25 and GBPC on the same date: one lapsed row', () => {
		expect(row(summary, 'GB')).toMatchObject({ status: 'lapsed', date: '2024-01-19', lastRenewalYear: 15 });
		expect(summary.states.filter((entry) => entry.state === 'GB')).toHaveLength(1);
	});

	it('a designated state with no lapse and no renewal fee has no row: it is in statesWithoutEvents, not in force', () => {
		expect(row(summary, 'IT')).toBeUndefined();
		expect(summary.statesWithoutEvents).toContain('IT');
		expect(summary.inForce).toEqual([]);
	});

	it('accounts for each designated and extension state one time: a row, or statesWithoutEvents', () => {
		// 35 designated states (AK of 2012) and 3 extension states (AX): AL, BA, RS.
		expect(summary.states).toHaveLength(8);
		expect(summary.statesWithoutEvents).toHaveLength(30);
		expect(summary.counts).toEqual({ lapsed: 8, unknown: 30 });
		expect(summary.statesWithoutEvents.slice(-3)).toEqual(['AL', 'BA', 'RS']);
	});
});

describe('deriveInForceSummary rules', () => {
	it('only an EP publication gets a summary', () => {
		expect(deriveInForceSummary({ docId: 'US10000000B2', events: [], designatedStates: [], extensionStates: [] })).toBeUndefined();
		expect(deriveInForceSummary({ docId: 'WO2020123456A1', events: [], designatedStates: [], extensionStates: [] })).toBeUndefined();
	});

	it('without a grant no state is listed', () => {
		const summary = derive({ grantDate: undefined, events: [event('AK', '2016-09-14', { designatedStates: ['DE', 'FR'] })] });
		expect(summary).toMatchObject({ granted: false, states: [], statesWithoutEvents: [], inForce: [], counts: {} });
		expect(summary.caveat).toContain('The legal events show no grant');
	});

	it('a post-grant event is evidence of grant when the record lists no B publication (a dated answer)', () => {
		const summary = derive({ grantDate: undefined, filingDate: undefined, events: [lapse('IT', '2020-01-01')] });
		expect(summary.granted).toBe(true);
		expect(summary).not.toHaveProperty('expiryDate');
	});

	it('a current renewal fee and no lapse is in force', () => {
		// Fee year 12 pays for the year that ends 2027-03-10.
		const summary = derive({ events: [fee('DE', '2026-03-02', 12), fee('DE', '2025-03-03', 11), fee('FR', '2026-03-20', 12)] });
		expect(row(summary, 'DE')).toEqual({ state: 'DE', status: 'in_force', lastRenewalDate: '2026-03-02', lastRenewalYear: 12 });
		expect(summary.inForce).toEqual(['DE', 'FR']);
		expect(summary.counts).toEqual({ in_force: 2, unknown: 2 });
	});

	it('a renewal fee whose paid year ended more than 12 months before is unknown: last_renewal_old', () => {
		// Fee year 8 pays until 2023-03-10; the record counts until 2024-03-10.
		const summary = derive({ events: [fee('DE', '2022-03-01', 8)] });
		expect(row(summary, 'DE')).toEqual({
			state: 'DE',
			status: 'unknown',
			reason: 'last_renewal_old',
			lastRenewalDate: '2022-03-01',
			lastRenewalYear: 8,
		});
	});

	it('without a filing date a renewal counts as current for 30 months', () => {
		const current = derive({ filingDate: undefined, events: [fee('DE', '2024-06-01', 9)] });
		const old = derive({ filingDate: undefined, events: [fee('DE', '2024-04-01', 9)] });
		expect([row(current, 'DE')?.status, row(old, 'DE')?.status]).toEqual(['in_force', 'unknown']);
	});

	it('the newest lapse of a state is used', () => {
		const summary = derive({ events: [lapse('IT', '2020-03-10'), lapse('IT', '2022-03-10')] });
		expect(row(summary, 'IT')).toMatchObject({ status: 'lapsed', date: '2022-03-10' });
	});

	it('a renewal fee paid after the lapse date makes the state unknown: the events disagree', () => {
		const summary = derive({ events: [lapse('IT', '2021-03-10'), fee('IT', '2026-03-01', 12)] });
		expect(row(summary, 'IT')).toEqual({
			state: 'IT',
			status: 'unknown',
			reason: 'fee_paid_after_lapse',
			date: '2021-03-10',
			code: 'PG25',
			lastRenewalDate: '2026-03-01',
			lastRenewalYear: 12,
		});
	});

	it('a lapse event without an effective date uses the date of the event, not the date of the record', () => {
		const summary = derive({
			events: [{ code: 'PG25', date: '2026-01-15', country: 'EP', text: null, gazette: { number: null, date: '2021-05-12' }, state: 'IT' }],
		});
		expect(row(summary, 'IT')).toMatchObject({ status: 'lapsed', date: '2021-05-12' });
	});

	it('a state that only an event names gets a row too', () => {
		const summary = derive({ events: [lapse('SE', '2020-03-10')] });
		expect(summary.states.map((entry) => entry.state)).toEqual(['SE']);
		expect(summary.statesWithoutEvents).toEqual(['DE', 'FR', 'GB', 'IT']);
	});

	it('after 20 years from the filing date each state that did not lapse is expired, with the computed date', () => {
		const summary = derive({
			filingDate: '2004-02-29',
			grantDate: '2008-01-09',
			events: [lapse('IT', '2010-02-28'), fee('DE', '2023-02-20', 20)],
		});
		expect(summary.expiryDate).toBe('2024-02-29');
		expect(row(summary, 'DE')).toEqual({ state: 'DE', status: 'expired', date: '2024-02-29', lastRenewalDate: '2023-02-20', lastRenewalYear: 20 });
		expect(row(summary, 'FR')).toEqual({ state: 'FR', status: 'expired', date: '2024-02-29' });
		expect(row(summary, 'IT')).toMatchObject({ status: 'lapsed', date: '2010-02-28' });
		expect(summary.counts).toEqual({ expired: 3, lapsed: 1 });
	});

	it('on the expiry date itself the patent is not expired', () => {
		const summary = derive({ filingDate: '2006-11-22', events: [fee('DE', '2025-11-20', 20)] });
		expect(row(summary, 'DE')?.status).toBe('in_force');
	});

	it('event 27W revokes the patent in each state', () => {
		const summary = derive({
			events: [event('26', '2020-03-11'), event('27W', '2022-09-14'), fee('DE', '2026-03-02', 12), lapse('IT', '2020-03-10')],
		});
		expect(summary.opposition).toBe('revoked');
		expect(summary.counts).toEqual({ revoked: 4 });
		expect(row(summary, 'DE')).toMatchObject({ status: 'revoked', date: '2022-09-14', code: '27W' });
	});

	it('reads the opposition codes: none filed, filed, rejected, maintained as amended', () => {
		const reading = (...codes: string[]) => derive({ events: codes.map((code) => event(code, '2020-06-03')) }).opposition;
		expect([reading(), reading('26N'), reading('26'), reading('26', '27O'), reading('27A', '26')]).toEqual([
			'none_recorded',
			'no_opposition_filed',
			'filed',
			'rejected',
			'maintained_amended',
		]);
	});

	it('events of a different office in the list are not read', () => {
		const summary = derive({ events: [{ ...lapse('DE', '2020-03-10'), country: 'US' }] });
		expect(row(summary, 'DE')).toBeUndefined();
		expect(summary.statesWithoutEvents).toContain('DE');
	});

	it('a registered unitary effect marks its states, and the unitary renewal fee applies to them', () => {
		const summary = derive({
			filingDate: '2020-03-10',
			grantDate: '2023-09-06',
			events: [
				event('U01', '2023-09-20', { text: 'REQUEST FOR UNITARY EFFECT FILED' }),
				event('U07', '2023-10-11', { text: 'UNITARY EFFECT REGISTERED', designatedStates: ['DE', 'FR', 'IT'], effectiveDate: '2023-09-06' }),
				event('U20', '2026-03-12', { text: 'RENEWAL FEE FOR THE EUROPEAN PATENT WITH UNITARY EFFECT PAID', paymentDate: '2026-03-05', feeYear: 7 }),
			],
		});
		expect(summary.unitaryEffect).toEqual({ status: 'registered', date: '2023-09-06', states: ['DE', 'FR', 'IT'] });
		expect(row(summary, 'DE')).toEqual({ state: 'DE', status: 'in_force', lastRenewalDate: '2026-03-05', lastRenewalYear: 7, unitary: true });
		// GB is not in the unitary effect: no national event, so unknown.
		expect(summary.statesWithoutEvents).toEqual(['GB']);
	});

	it('a unitary state with no renewal fee recorded is unknown, with its own reason', () => {
		const summary = derive({
			events: [event('U07', '2023-10-11', { text: 'UNITARY EFFECT REGISTERED', designatedStates: ['DE'] })],
		});
		expect(row(summary, 'DE')).toEqual({ state: 'DE', status: 'unknown', reason: 'unitary_effect_no_renewal_recorded', unitary: true });
	});

	it('a request for unitary effect alone marks no state', () => {
		const summary = derive({ events: [event('U01', '2023-09-20', { text: 'REQUEST FOR UNITARY EFFECT FILED' })] });
		expect(summary.unitaryEffect).toEqual({ status: 'requested', date: '2023-09-20' });
		expect(summary.states.some((entry) => entry.unitary)).toBe(false);
	});
});
