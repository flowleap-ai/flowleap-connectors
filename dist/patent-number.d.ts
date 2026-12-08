export interface ParsedNumber {
    country: string;
    /**
     * Letter prefix on the serial, e.g. 'D' from `USD1146627` or 'H' from
     * `JPH11101709`, or '' when the serial is bare. See
     * SERIAL_PREFIXES_BY_COUNTRY.
     */
    serialPrefix: string;
    /**
     * The NUMERIC part of the serial only, with any serial prefix removed. This
     * is what the US pre-grant year/serial arithmetic below operates on — never
     * concatenate it back onto the country code by itself, or a prefixed number
     * collapses onto a different document (`USD1146627` -> `US1146627`). Use
     * `serial` for that.
     */
    digits: string;
    /** The serial as written, prefix included: 'D1146627', '1000000'. */
    serial: string;
    /** Kind code without its trailing digit, e.g. 'A' from 'A1', or '' if absent. */
    kindLetter: string;
    /** Full kind code as written, e.g. 'A1', 'B1', or '' if absent. */
    kind: string;
}
/**
 * Split a raw publication number into country, serial and kind code.
 * Accepts OPS/DOCDB-ish inputs: `US20260069159`, `US-2026069159-A1`,
 * `US 2026/0069159 A1`, `EP1000000B1`. Returns null when there is no country+serial.
 * Also the parse step of the PATSTAT graph engine's `resolve` (#226).
 *
 * The serial may carry one of the SERIAL_PREFIXES — `USD1146627.S` is a design
 * patent, `USPP12345.P2` a plant patent, `USRE45123.E` a reissue. Those arrive
 * unannounced in any search page over a large US portfolio, so refusing them
 * is not an option: the earlier bare-digits regex returned null for every one,
 * and the resulting throw failed the WHOLE page (see publicationLookup).
 */
export declare function parsePublicationNumber(raw: string): ParsedNumber | null;
/** Strip leading zeros from a digit string, keeping at least one digit. */
export declare function stripLeadingZeros(digits: string): string;
/**
 * Whether a digit string looks like a US pre-grant publication number: an 11- or
 * 10-digit string whose first four digits are a plausible publication year. Used
 * only when no kind code disambiguates.
 */
export declare function looksPreGrant(digits: string): boolean;
/**
 * Canonical US full-text lookup key for a publication number, or null if the
 * number is not US. Reconciles the OPS/BigQuery leading-zero divergence:
 *
 *   US20260069159 (OPS)      → year 2026, serial 0069159 → 69159 → "US202669159"
 *   US-2026069159-A1 (BQ)    → year 2026, serial 069159  → 69159 → "US202669159"
 *   US-7650331-B1 (granted)  → number 7650331            →         "US7650331"
 *
 * When no kind code is present, the pre-grant vs granted split falls back to the
 * year-prefix heuristic (`looksPreGrant`).
 */
export declare function canonicalUsPubKey(raw: string): string | null;
/**
 * The SQL expression that produces the SAME canonical key from a BigQuery
 * `patents-public-data.patents.publications` row, given the publication_number
 * column expression `col` (e.g. `p.publication_number`, form `US-2026069159-A1`).
 * MUST stay in lockstep with `canonicalUsPubKey`. Returns NULL for non-US rows,
 * and — because the digit capture `^US-?(\d+)` finds no digits after the country
 * code, and CONCAT propagates that NULL — also for the prefixed US series
 * (`US-D1146627-S`, `US-RE45123-E`, …). `canonicalUsPubKey` returns null for
 * exactly those, so both sides agree: they are simply not in the table.
 */
export declare function usPubKeySql(col: string): string;
//# sourceMappingURL=patent-number.d.ts.map