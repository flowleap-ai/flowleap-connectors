/**
 * The publication week of the weekly downloads and the period of a register
 * extract.
 *
 * Ported from `helpers.go` of the Go client github.com/patent-dev/dpma-connect-plus
 * (`FormatPublicationWeek`, `ParsePublicationWeek`, `ValidatePeriod`; MIT
 * licence, Copyright (c) Funktionslust GmbH / patent.dev, read at commit
 * 98bb7f7). The licence text is in THIRD_PARTY_NOTICES.md of this package.
 */

import { DPMA_EXTRACT_PERIODS, type DpmaExtractPeriod } from './types.js';

function validWeek(year: number, week: number): boolean {
	return Number.isInteger(year) && Number.isInteger(week) && year >= 1 && year <= 9999 && week >= 1 && week <= 53;
}

/**
 * The publication week as the DPMA writes it: `YYYYWW`, for example `202445`.
 * @returns undefined when the year is not 1 to 9999 or the week is not 1 to 53.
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
