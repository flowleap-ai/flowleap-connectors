/**
 * The synthetic mark (ADR 0043 T20). The INPI double puts the attribute
 * `flowleap-synthetic="inpi-double"` on the root of each record and on each
 * hit of a search. The caller says what it expects, from its identity: a
 * `SyntheticIdentity` expects synthetic data, a `ValidatedIdentity` real data.
 * The check fails closed. A real INPI answer needs no mark.
 */
import type { InpiParseFailure, InpiSyntheticMark } from './types.js';

export type InpiExpectation = 'synthetic' | 'real';

export const SYNTHETIC_ATTRIBUTE = 'flowleap-synthetic';
const SYNTHETIC_VALUE: InpiSyntheticMark = 'inpi-double';

/** The mark of one record or hit, or why it is refused. `value` is the attribute as written, or undefined. */
export function checkSyntheticMark(
	value: string | undefined,
	expectation: InpiExpectation,
	/** Fixed text of the package, never a value of INPI's answer. */
	what: 'the record' | 'a hit of the search',
): { readonly ok: true; readonly synthetic: InpiSyntheticMark | null } | { readonly ok: false; readonly error: InpiParseFailure } {
	if (expectation === 'real') {
		if (value === undefined) return { ok: true, synthetic: null };
		return { ok: false, error: { kind: 'synthetic-mark-in-real-data', message: `Real INPI data was expected, and ${what} carries the synthetic mark.` } };
	}
	if (value === undefined) return { ok: false, error: { kind: 'synthetic-mark-missing', message: `Synthetic data was expected, and ${what} has no synthetic mark.` } };
	if (value !== SYNTHETIC_VALUE) return { ok: false, error: { kind: 'synthetic-mark-unknown', message: `${what} carries a synthetic mark that is not "${SYNTHETIC_VALUE}".` } };
	return { ok: true, synthetic: SYNTHETIC_VALUE };
}
