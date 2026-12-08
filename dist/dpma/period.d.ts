/**
 * The publication week of the weekly downloads and the period of a register
 * extract.
 *
 * Ported from `helpers.go` of the Go client github.com/patent-dev/dpma-connect-plus
 * (`FormatPublicationWeek`, `ParsePublicationWeek`, `ValidatePeriod`; MIT
 * licence, Copyright (c) Funktionslust GmbH / patent.dev, read at commit
 * 98bb7f7). The licence text is in THIRD_PARTY_NOTICES.md of this package.
 * The check of ISO week 53 is not in the Go client.
 */
import { type DpmaExtractPeriod } from './types.js';
/**
 * The publication week as the DPMA writes it: `YYYYWW`, for example `202445`.
 * The week is the ISO week.
 * @returns undefined when the year is not 1 to 9999, or the week is not 1 to
 * 52 (53 in a year that has 53 ISO weeks).
 */
export declare function formatDpmaPublicationWeek(year: number, week: number): string | undefined;
/** Read a publication week `YYYYWW`. Undefined when the value has another form or is out of range. */
export declare function parseDpmaPublicationWeek(value: string): {
    readonly year: number;
    readonly week: number;
} | undefined;
/** True for a period of a register extract: `daily`, `weekly`, `monthly` or `yearly`. */
export declare function isDpmaExtractPeriod(value: string): value is DpmaExtractPeriod;
//# sourceMappingURL=period.d.ts.map