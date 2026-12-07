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
export function isDpmaRegisteredNumber(value: string): boolean {
	return /^[Ee]?\d+$/.test(value.trim());
}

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
export function classifyDpmaRegisteredNumber(leading: string): DpmaRegisteredNumberClass | undefined {
	const match = /^([A-Z]*)(\d+)$/.exec(leading.trim());
	if (!match) return undefined;
	const [, prefix, digits] = match as unknown as [string, string, string];
	if (prefix === '') return { system: 'DE', country: 'DE' };
	if (prefix === 'E') return { system: 'EP', country: 'EP' };
	if (prefix.length === 2 && digits.length === 10) return { system: 'PCT', country: 'WO', receivingOffice: prefix };
	if (prefix === 'DD') return { system: 'DD', country: 'DD' };
	return undefined;
}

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
export function normalizeDpmaPublicationDocNumber(docNumber: string): string {
	const value = docNumber.replace(/\s+/g, '');
	const trimmed = value.replace(/^0+/, '');
	return trimmed === '' && value !== '' ? '0' : trimmed;
}

/**
 * Split a publication number into country, number and kind code. It reads the
 * forms people write (`DE10027360A1`, `de 100 27 360 A1`, `EP4780303`,
 * `10027360`) and the forms the register writes (`000010027360`,
 * `DD000000136869A1`), and the WO form with a slash (`WO2020/001234A1`).
 * Spaces do not count and letters become upper case.
 * @returns undefined when the value is not an optional two-letter country,
 * digits, and an optional kind code (one letter and an optional digit).
 */
export function parseDpmaPublicationNumber(value: string): DpmaPublicationNumber | undefined {
	const compact = value.replace(/\s+/g, '').toUpperCase();
	// The WO form with a slash: WO2020/001234A1 is WO2020001234A1 (year, then a serial number of six digits).
	const wo = /^WO(\d{4})\/(\d{1,6})([A-Z]\d?)?$/.exec(compact);
	if (wo) return { country: 'WO', number: `${wo[1]}${wo[2]!.padStart(6, '0')}`, ...(wo[3] ? { kind: wo[3] } : {}) };
	const match = /^([A-Z]{2})?(\d+)([A-Z]\d?)?$/.exec(compact);
	if (!match) return undefined;
	const [, country, digits, kind] = match;
	return { ...(country ? { country } : {}), number: normalizeDpmaPublicationDocNumber(digits!), ...(kind ? { kind } : {}) };
}

/**
 * True when two publication numbers name the same publication: the numbers
 * are equal, and so are country and kind code where BOTH sides give them.
 * `DE10027360` matches the A1 and the B4 publication.
 */
function sameNumber(a: DpmaPublicationNumber, b: DpmaPublicationNumber): boolean {
	if (a.number === '' || a.number !== b.number) return false;
	if (a.country && b.country && a.country !== b.country) return false;
	return !a.kind || !b.kind || a.kind === b.kind;
}

/**
 * True when a publication of a register record (a `publications` entry or a
 * `regionalPublications` entry) is the publication that `requested` names, for
 * example `DE10027360A1`. The zeros of the register do not count.
 */
export function dpmaPublicationNumbersMatch(
	reference: { readonly country?: string; readonly number?: string; readonly kind?: string },
	requested: string,
): boolean {
	const own = parseDpmaPublicationNumber(`${reference.country ?? ''}${reference.number ?? ''}${reference.kind ?? ''}`);
	const other = parseDpmaPublicationNumber(requested);
	return own !== undefined && other !== undefined && sameNumber(own, other);
}
