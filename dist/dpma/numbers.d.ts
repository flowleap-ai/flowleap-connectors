/**
 * The number forms of DPMAregister.
 *
 * Ported from `numbers.go` and `isRegisteredNumber` of the Go client
 * github.com/patent-dev/dpma-connect-plus (MIT licence, Copyright (c)
 * Funktionslust GmbH / patent.dev, read at commit 98bb7f7). The licence text is in THIRD_PARTY_NOTICES.md of this package.
 */
import type { DpmaRegisteredNumberClass } from './types.js';
/**
 * True when the value is a file number that `getRegisterInfo` takes as it is,
 * with no search first:
 * - digits only, with the check digit, for a German file (`100273629`,
 *   `1120190012347` for the DE national phase of a PCT application);
 * - `E` and digits for a European file in the German register (`E247834666`
 *   is EP 24 78 3466.6).
 *
 * The register also has PCT file numbers such as `CN2019089592`. They have the
 * form of a publication number (`DE10027362`), so take them only from a
 * search hit, never from what a person typed.
 */
export declare function isDpmaRegisteredNumber(value: string): boolean;
/**
 * Classify a leading file number AS THE REGISTER GIVES IT in a search hit:
 *
 *     digits only               -> German file   (DE)
 *     "E" + digits              -> European file (EP)
 *     two letters + ten digits  -> PCT file      (WO, receiving office = the letters)
 *     "DD" + digits             -> GDR patent    (DD)
 *
 * Do not give it what a person typed: `DE10027362` has the form of a PCT
 * file number. Any other form gives undefined.
 */
export declare function classifyDpmaRegisteredNumber(leading: string): DpmaRegisteredNumberClass | undefined;
/** A publication number in its parts. `number` has no leading zeros. */
export interface DpmaPublicationNumber {
    /** The two-letter office code. Absent when the input had none. */
    readonly country?: string;
    readonly number: string;
    /** The kind code (`A1`, `B4`, `U1`). Absent when the input had none. */
    readonly kind?: string;
}
/**
 * Remove the spaces and the leading zeros of a publication doc-number:
 * `000010027360` becomes `10027360`. A value of zeros only becomes `0`.
 */
export declare function normalizeDpmaPublicationDocNumber(docNumber: string): string;
/**
 * Split a publication number into country, number and kind code. It reads the
 * forms people write (`DE10027360A1`, `de 100 27 360 A1`, `EP4780303`,
 * `10027360`) and the forms the register writes (`000010027360`,
 * `DD000000136869A1`), and the WO form with a slash (`WO2020/001234A1`).
 * Spaces do not count and letters become upper case.
 * @returns undefined when the value is not an optional two-letter country,
 * digits, and an optional kind code (one letter and an optional digit).
 */
export declare function parseDpmaPublicationNumber(value: string): DpmaPublicationNumber | undefined;
/**
 * True when a publication of a register record (a `publications` entry or a
 * `regionalPublications` entry) is the publication that `requested` names, for
 * example `DE10027360A1`. The zeros of the register do not count.
 */
export declare function dpmaPublicationNumbersMatch(reference: {
    readonly country?: string;
    readonly number?: string;
    readonly kind?: string;
}, requested: string): boolean;
//# sourceMappingURL=numbers.d.ts.map