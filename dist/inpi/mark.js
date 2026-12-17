export const SYNTHETIC_ATTRIBUTE = 'flowleap-synthetic';
const SYNTHETIC_VALUE = 'inpi-double';
/** The mark of one record or hit, or why it is refused. `value` is the attribute as written, or undefined. */
export function checkSyntheticMark(value, expectation, 
/** Fixed text of the package, never a value of INPI's answer. */
what) {
    if (expectation === 'real') {
        if (value === undefined)
            return { ok: true, synthetic: null };
        return { ok: false, error: { kind: 'synthetic-mark-in-real-data', message: `Real INPI data was expected, and ${what} carries the synthetic mark.` } };
    }
    if (value === undefined)
        return { ok: false, error: { kind: 'synthetic-mark-missing', message: `Synthetic data was expected, and ${what} has no synthetic mark.` } };
    if (value !== SYNTHETIC_VALUE)
        return { ok: false, error: { kind: 'synthetic-mark-unknown', message: `${what} carries a synthetic mark that is not "${SYNTHETIC_VALUE}".` } };
    return { ok: true, synthetic: SYNTHETIC_VALUE };
}
//# sourceMappingURL=mark.js.map