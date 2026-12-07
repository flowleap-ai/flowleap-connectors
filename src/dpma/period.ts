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

import { DPMA_EXTRACT_PERIODS, type DpmaExtractPeriod } from './types.js';

/** The weekday of 31 December of `year` in the Gregorian calendar, 0 = Sunday … 6 = Saturday. */
function lastDayWeekday(year: number): number {
	return (year + Math.floor(year / 4) - Math.floor(year / 100) + Math.floor(year / 400)) % 7;
}

/**
 * True when the year has 53 ISO weeks: it starts on a Thursday, or it is a
 * leap year that starts on a Wednesday (2015, 2020 and 2026 do; 2025 does not).
 */
function hasIsoWeek53(year: number): boolean {
	return lastDayWeekday(year) === 4 || lastDayWeekday(year - 1) === 3;
}

function validWeek(year: number, week: number): boolean {
	if (!Number.isInteger(year) || !Number.isInteger(week) || year < 1 || year > 9999 || week < 1) return false;
	return week <= 52 || (week === 53 && hasIsoWeek53(year));
}

/**
 * The publication week as the DPMA writes it: `YYYYWW`, for example `202445`.
 * The week is the ISO week.
 * @returns undefined when the year is not 1 to 9999, or the week is not 1 to
 * 52 (53 in a year that has 53 ISO weeks).
 */
export function formatDpmaPublicationWeek(year: number, week: number): string | undefined {
	if (!validWeek(year, week)) return undefined;
	return `${String(year).padStart(4, '0')}${String(week).padStart(2, '0')}`;
}

/** Read a publication week `YYYYWW`. Undefined when the value has another form or is out of range. */
export function parseDpmaPublicationWeek(value: string): { readonly year: number; readonly week: number } | undefined {
	const match = /^(\d{4})(\d{2})$/.exec(value);
	if (!match) return undefined;
	const year = Number(match[1]);
	const week = Number(match[2]);
	return validWeek(year, week) ? { year, week } : undefined;
}

/** True for a period of a register extract: `daily`, `weekly`, `monthly` or `yearly`. */
export function isDpmaExtractPeriod(value: string): value is DpmaExtractPeriod {
	return (DPMA_EXTRACT_PERIODS as readonly string[]).includes(value);
}
