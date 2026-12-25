/**
 * The synthetic mark (ADR 0043 T20). The INPI double puts the attribute
 * `flowleap-synthetic="inpi-double"` on the root of each record and on each
 * hit of a search. The caller says what it expects, from its identity: a
 * `SyntheticIdentity` expects synthetic data, a `ValidatedIdentity` real data.
 * The check fails closed. A real INPI answer needs no mark.
 */
import type { InpiParseFailure, InpiSyntheticMark } from './types.js';
export type InpiExpectation = 'synthetic' | 'real';
export declare const SYNTHETIC_ATTRIBUTE = "flowleap-synthetic";
/** The mark of one record or hit, or why it is refused. `value` is the attribute as written, or undefined. */
export declare function checkSyntheticMark(value: string | undefined, expectation: InpiExpectation, 
/** Fixed text of the package, never a value of INPI's answer. */
what: 'the record' | 'a hit of the search'): {
    readonly ok: true;
    readonly synthetic: InpiSyntheticMark | null;
} | {
    readonly ok: false;
    readonly error: InpiParseFailure;
};
//# sourceMappingURL=mark.d.ts.map