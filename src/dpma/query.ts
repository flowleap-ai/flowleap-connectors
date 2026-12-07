/**
 * The expert query language of DPMAregister ("Expertenrecherche"), for the
 * patent and utility model service: a tokenizer, a validator and the field
 * codes.
 *
 * Ported from `query/query.go` and `query/fields.go` of the Go client
 * github.com/patent-dev/dpma-connect-plus (MIT licence, Copyright (c)
 * Funktionslust GmbH / patent.dev, read at commit 98bb7f7). The licence text is in THIRD_PARTY_NOTICES.md of this package. The Go client took the field codes
 * from the DPMA help pages "Recherchefelder" (patgbm) and did not test each
 * code against the live service. A query that this validator refuses can
 * still be one that the DPMA reads, so `searchDpmaRegister` does not run the
 * validator. Run `validateDpmaPatentQuery` first where a person or an agent
 * writes the query.
 *
 * The syntax: `FIELD=value` with `=`, `>=`, `<=`, `>`, `<`; the operators
 * AND/UND, OR/ODER, NOT/NICHT in any case; quoted values; parentheses;
 * procedure data in braces (`{VST=… UND VSTT=…}`); `exists FIELD`; and the
 * wildcards `?` (any characters), `!` (one character), `#` (one or no character).
 */

import type { DpmaResult } from './types.js';

/** The input that a field takes. A date is `dd.mm.yyyy`. */
export type DpmaFieldInput = 'text' | 'date';

/** One search field of the patent and utility model service. */
export interface DpmaQueryField {
	/** The code in a query, for example `TI`. */
	readonly code: string;
	/** The German name of the DPMA. */
	readonly name: string;
	readonly description: string;
	readonly input: DpmaFieldInput;
}

/** The search fields of the patent and utility model service (Schnittstellenbeschreibung, sections 2.6.1 to 2.6.3). */
export const DPMA_PATENT_FIELDS: Readonly<Record<string, DpmaQueryField>> = {
	// Shared fields (Stammdaten gemeinsam)
	AKZ: { code: "AKZ", name: "Aktenzeichen/Veröffentlichungsnummer", description: "file number / publication number", input: "text" },
	PN: { code: "PN", name: "Veröffentlichungsnummer", description: "publication number (DEPN + EPWOPN combined)", input: "text" },
	PNN: { code: "PNN", name: "Veröffentlichte Dokumente Dokumentennummer", description: "publication number without country/kind code", input: "text" },
	INH: { code: "INH", name: "Anmelder/Inhaber", description: "applicant / proprietor", input: "text" },
	IN: { code: "IN", name: "Erfinder", description: "inventor", input: "text" },
	AT: { code: "AT", name: "Anmeldetag", description: "filing date", input: "date" },
	DAT: { code: "DAT", name: "Anmeldetag DE", description: "effective filing date for Germany", input: "date" },
	TI: { code: "TI", name: "Bezeichnung/Titel", description: "title / designation", input: "text" },
	FT: { code: "FT", name: "Fälligkeitstag", description: "fee due date", input: "date" },
	FG: { code: "FG", name: "Fälligkeit Grund", description: "fee due reason", input: "text" },
	FOEZ: { code: "FOEZ", name: "Förderkennzeichen", description: "public funding identifier", input: "text" },
	IC: { code: "IC", name: "IPC-Klasse", description: "IPC classification (main + secondary)", input: "text" },
	ICM: { code: "ICM", name: "IPC-Hauptklasse", description: "IPC main classification", input: "text" },
	ICMV: { code: "ICMV", name: "IPC-Version Hauptklasse", description: "IPC main classification version", input: "text" },
	ICS: { code: "ICS", name: "IPC-Nebenklasse", description: "IPC secondary classification", input: "text" },
	ICSV: { code: "ICSV", name: "IPC-Version Nebenklasse", description: "IPC secondary classification version", input: "text" },
	LIZ: { code: "LIZ", name: "Lizenz", description: "license declaration", input: "text" },
	PUB: { code: "PUB", name: "Publikationstag", description: "publication date", input: "date" },
	SART: { code: "SART", name: "Schutzrechtsart", description: "protection right type (Patent, Gebrauchsmuster, etc.)", input: "text" },
	ST: { code: "ST", name: "Status", description: "current status of the protection right", input: "text" },
	EREGT: { code: "EREGT", name: "Tag der ersten Übernahme in DPMAregister", description: "date first entered in DPMAregister", input: "date" },
	REGT: { code: "REGT", name: "Tag der letzten Aktualisierung", description: "date of last update in DPMAregister", input: "date" },
	VSTT: { code: "VSTT", name: "Verfahrensstandtag", description: "procedure status date", input: "date" },
	VST: { code: "VST", name: "Verfahrensstand", description: "procedure status (use in curly braces)", input: "text" },
	PET: { code: "PET", name: "Veröffentlichungstag der Erteilung/Eintragung", description: "publication date of grant/registration", input: "date" },
	VTR: { code: "VTR", name: "Vertreter", description: "representative (patent attorney)", input: "text" },
	AB: { code: "AB", name: "Abstract", description: "abstract text", input: "text" },
	EVT: { code: "EVT", name: "Erstveröffentlichungstag", description: "date of first publication", input: "date" },
	// Patent-specific fields (Stammdaten Patente)
	EAT: { code: "EAT", name: "Anmeldetag EP", description: "effective filing date for EP patent", input: "date" },
	WAT: { code: "WAT", name: "Anmeldetag WO", description: "effective filing date for PCT application", input: "date" },
	PRC: { code: "PRC", name: "Ausländische Priorität Land", description: "foreign priority country", input: "text" },
	PRNA: { code: "PRNA", name: "Ausländische Priorität Aktenzeichen", description: "foreign priority application number", input: "text" },
	PRDA: { code: "PRDA", name: "Ausländische Priorität Datum", description: "foreign priority date", input: "date" },
	APR: { code: "APR", name: "Ausstellungspriorität", description: "exhibition priority name", input: "text" },
	APRD: { code: "APRD", name: "Ausstellungspriorität Datum", description: "exhibition priority date", input: "date" },
	EDS: { code: "EDS", name: "Benannte Vertragsstaaten EP", description: "designated contracting states EP", input: "text" },
	DS: { code: "DS", name: "Benennungs-/Bestimmungsstaaten", description: "designated states (EDS + WDS combined)", input: "text" },
	WDS: { code: "WDS", name: "Bestimmungsstaaten WO", description: "designated states WO/PCT", input: "text" },
	CT: { code: "CT", name: "Entgegenhaltungen", description: "citations / prior art references", input: "text" },
	CTNP: { code: "CTNP", name: "Entgegenhaltungen NPL", description: "non-patent literature citations", input: "text" },
	DPRN: { code: "DPRN", name: "Designpriorität Aktenzeichen", description: "design priority application number", input: "text" },
	DPRC: { code: "DPRC", name: "Designpriorität Land", description: "design priority country", input: "text" },
	DPRD: { code: "DPRD", name: "Designpriorität Datum", description: "design priority date", input: "date" },
	PRN: { code: "PRN", name: "Inländische Priorität Aktenzeichen", description: "domestic priority application number", input: "text" },
	PRD: { code: "PRD", name: "Inländische Priorität Datum", description: "domestic priority date", input: "date" },
	TAAKZ: { code: "TAAKZ", name: "Teilung/Ausscheidung aus Aktenzeichen", description: "divisional application file number", input: "text" },
	TIAKZ: { code: "TIAKZ", name: "Teilung/Ausscheidung in Aktenzeichen", description: "split-off application file number", input: "text" },
	DEPN: { code: "DEPN", name: "Veröffentlichte DE-Dokumente", description: "published DE document numbers", input: "text" },
	EPWOPN: { code: "EPWOPN", name: "Veröffentlichte EP-/WO-Dokumente", description: "published EP/WO document numbers", input: "text" },
	PC: { code: "PC", name: "Veröffentlichte Dokumente Ländercode", description: "publication country code", input: "text" },
	PCOD: { code: "PCOD", name: "Veröffentlichte Dokumente Schriftartencode", description: "publication kind code", input: "text" },
	EPN: { code: "EPN", name: "Veröffentlichungsnummer EP", description: "EP publication number", input: "text" },
	WPN: { code: "WPN", name: "Veröffentlichungsnummer WO", description: "WO/PCT publication number", input: "text" },
	LANG: { code: "LANG", name: "Veröffentlichungssprache", description: "publication language (ELANG + WLANG combined)", input: "text" },
	ELANG: { code: "ELANG", name: "Veröffentlichungssprache EP", description: "EP publication language", input: "text" },
	WLANG: { code: "WLANG", name: "Veröffentlichungssprache WO", description: "WO publication language", input: "text" },
	// Utility model specific (Gebrauchsmuster)
	AAAKZ: { code: "AAAKZ", name: "Abzweigung aus Aktenzeichen", description: "branched-off from file number", input: "text" },
	EAKZ: { code: "EAKZ", name: "Aktenzeichen EP", description: "EP file number linked to utility model", input: "text" },
	ET: { code: "ET", name: "Eintragungstag", description: "registration date (utility model/topography)", input: "date" },
	GBMNAT: { code: "GBMNAT", name: "PCT Eintritt nationale Phase Gebrauchsmuster", description: "PCT national phase entry date for utility model", input: "date" },
	NVWT: { code: "NVWT", name: "Tag der ersten nicht vertraulichen Verwertung", description: "date of first non-confidential use (topography)", input: "text" },
	// Schutzzertifikate (supplementary protection certificates)
	TIEZ: { code: "TIEZ", name: "Bezeichnung des Erzeugnisses", description: "product designation (SPC)", input: "text" },
	TIGZ: { code: "TIGZ", name: "Bezeichnung des Grundpatents", description: "basic patent title (SPC)", input: "text" },
	GEC: { code: "GEC", name: "Genehmigung EU Land", description: "EU marketing authorization country", input: "text" },
	GEN: { code: "GEN", name: "Genehmigung EU Nummer", description: "EU marketing authorization number", input: "text" },
	GES: { code: "GES", name: "Genehmigung EU Stelle", description: "EU marketing authorization authority", input: "text" },
	GET: { code: "GET", name: "Genehmigung EU Tag", description: "EU marketing authorization date", input: "date" },
	GIN: { code: "GIN", name: "Genehmigung Inland Nummer", description: "domestic marketing authorization number", input: "text" },
	GIS: { code: "GIS", name: "Genehmigung Inland Stelle", description: "domestic marketing authorization authority", input: "text" },
	GIT: { code: "GIT", name: "Genehmigung Inland Tag", description: "domestic marketing authorization date", input: "date" },
	GAKZ: { code: "GAKZ", name: "Grundpatent Aktenzeichen", description: "basic patent file number (SPC)", input: "text" },
	GEAKZ: { code: "GEAKZ", name: "Grundpatent Aktenzeichen EP", description: "basic patent EP file number (SPC)", input: "text" },
	LB: { code: "LB", name: "Laufzeit Beginn", description: "SPC term start date", input: "date" },
	LE: { code: "LE", name: "Laufzeit Ende", description: "SPC term end date", input: "date" },
	OT: { code: "OT", name: "Veröffentlichungstag der Zertifikatsanmeldung", description: "SPC application publication date", input: "date" },
	VZ: { code: "VZ", name: "Verwendung des Zertifikats", description: "SPC use (Arzneimittel/Pflanzenschutzmittel)", input: "text" },
	// Procedure data fields (used inside curly braces)
	PART: { code: "PART", name: "Verfahrensart (Patentblatt)", description: "procedure type for patent gazette", input: "text" },
	VT: { code: "VT", name: "Verfahrensstand-Monat", description: "procedure status month (format: Mnn-yyyy)", input: "text" },
	HN: { code: "HN", name: "Heftnummer", description: "gazette issue number", input: "text" },
	PJ: { code: "PJ", name: "Publikationsjahr", description: "publication year", input: "text" },
};

/** The field of a code, or undefined. Codes are case sensitive. */
export function dpmaPatentField(code: string): DpmaQueryField | undefined {
	return Object.hasOwn(DPMA_PATENT_FIELDS, code) ? DPMA_PATENT_FIELDS[code] : undefined;
}

/** The Boolean operators of an expert query, in English and in German. */
export const DPMA_BOOLEAN_OPERATORS = ['AND', 'OR', 'NOT', 'UND', 'ODER', 'NICHT'] as const;

/** The comparisons between a field and its value. */
export const DPMA_COMPARISON_OPERATORS = ['=', '>=', '<=', '>', '<'] as const;

const OPERATORS = new Set<string>(DPMA_BOOLEAN_OPERATORS);

/** True for a Boolean operator: AND, OR, NOT, UND, ODER, NICHT, in any case. */
export function isDpmaQueryOperator(value: string): boolean {
	return OPERATORS.has(value.toUpperCase());
}

export type DpmaQueryTokenType = 'field' | 'operator' | 'value' | 'equals' | 'lparen' | 'rparen' | 'lbrace' | 'rbrace' | 'quote';

export interface DpmaQueryToken {
	readonly type: DpmaQueryTokenType;
	readonly value: string;
	/** The position of the token in the query, counted in characters from 0. */
	readonly position: number;
}

/** A parsed expert query. */
export interface DpmaParsedQuery {
	readonly raw: string;
	readonly tokens: readonly DpmaQueryToken[];
	readonly valid: boolean;
	/** Each problem that the validator found. Empty when `valid`. */
	readonly errors: readonly string[];
	/** The field codes of the query, each one time, in order. */
	readonly fields: readonly string[];
}

/** `exists` is a prefix keyword. The tokenizer gives it as an operator token. */
function isExists(value: string): boolean {
	return value.toLowerCase() === 'exists';
}

function tokenize(query: string): DpmaQueryToken[] {
	const tokens: { type: DpmaQueryTokenType; value: string; position: number }[] = [];
	const chars = [...query];
	let current = '';
	let start = 0;
	let inQuotes = false;

	const flush = (forced?: DpmaQueryTokenType) => {
		if (current === '') return;
		const type = forced ?? (isDpmaQueryOperator(current) || isExists(current) ? 'operator' : 'value');
		tokens.push({ type, value: current, position: start });
		current = '';
	};

	for (let index = 0; index < chars.length; index++) {
		const char = chars[index]!;
		if (char === '"') {
			if (inQuotes) {
				// The end of a quoted value: the value is one token, even when it is empty.
				tokens.push({ type: 'value', value: current, position: start });
				current = '';
				tokens.push({ type: 'quote', value: '"', position: index });
				inQuotes = false;
			} else {
				flush();
				tokens.push({ type: 'quote', value: '"', position: index });
				inQuotes = true;
			}
			start = index + 1;
		} else if (inQuotes) {
			if (current === '') start = index;
			current += char;
		} else if (char === '=' || char === '<' || char === '>') {
			// The token before a comparison operator is a field, with or without a space between them.
			flush();
			const previous = tokens.at(-1);
			if (previous) previous.type = 'field';
			if ((char === '<' || char === '>') && chars[index + 1] === '=') {
				tokens.push({ type: 'equals', value: `${char}=`, position: index });
				index++;
			} else {
				tokens.push({ type: 'equals', value: char, position: index });
			}
			start = index + 1;
		} else if (char === '(' || char === ')' || char === '{' || char === '}') {
			flush();
			const type = ({ '(': 'lparen', ')': 'rparen', '{': 'lbrace', '}': 'rbrace' } as const)[char];
			tokens.push({ type, value: char, position: index });
			start = index + 1;
		} else if (/\s/.test(char)) {
			flush();
			start = index + 1;
		} else {
			if (current === '') start = index;
			current += char;
		}
	}
	// An unclosed quoted tail is a value, so that `TI="AND` does not end with an operator.
	flush(inQuotes ? 'value' : undefined);
	return tokens;
}

function isBoolean(token: DpmaQueryToken | undefined): boolean {
	return token?.type === 'operator' && isDpmaQueryOperator(token.value);
}

function checkPairs(tokens: readonly DpmaQueryToken[], open: DpmaQueryTokenType, close: DpmaQueryTokenType, name: string, errors: string[]): void {
	let depth = 0;
	for (const token of tokens) {
		if (token.type === open) depth++;
		if (token.type === close && --depth < 0) {
			errors.push(`unmatched closing ${name === 'parentheses' ? 'parenthesis' : 'brace'} at position ${token.position}`);
			return;
		}
	}
	if (depth > 0) errors.push(`unclosed ${name}: ${depth} opening without matching closing`);
}

function validate(tokens: readonly DpmaQueryToken[]): string[] {
	const errors: string[] = [];
	checkPairs(tokens, 'lparen', 'rparen', 'parentheses', errors);
	checkPairs(tokens, 'lbrace', 'rbrace', 'braces', errors);

	const quotes = tokens.filter((token) => token.type === 'quote');
	if (quotes.length % 2 !== 0) errors.push(`unterminated quoted value: quote at position ${quotes.at(-1)!.position} has no closing quote`);

	tokens.forEach((token, index) => {
		if (token.type === 'field' && tokens[index + 1]?.type === 'equals' && dpmaPatentField(token.value) === undefined) {
			errors.push(`unknown field "${token.value}" at position ${token.position}`);
		}
	});

	const firstToken = tokens[0];
	const lastToken = tokens.at(-1);
	if (isBoolean(firstToken)) errors.push(`query cannot start with operator "${firstToken!.value}" at position ${firstToken!.position}`);
	if (isBoolean(lastToken)) errors.push(`query cannot end with operator "${lastToken!.value}" at position ${lastToken!.position}`);
	tokens.forEach((token, index) => {
		if (index > 0 && isBoolean(token) && isBoolean(tokens[index - 1])) {
			errors.push(`adjacent operators "${tokens[index - 1]!.value}" and "${token.value}" at position ${token.position}`);
		}
		if (token.type === 'equals') {
			const next = tokens[index + 1];
			if (next?.type !== 'value' && next?.type !== 'quote') errors.push(`missing value after "${token.value}" at position ${token.position}`);
		}
	});

	const hasPattern = tokens.some(
		(token, index) => index < tokens.length - 1 && ((token.type === 'field' && tokens[index + 1]!.type === 'equals') || (token.type === 'operator' && isExists(token.value))),
	);
	if (tokens.length === 0) errors.push('query has no tokens');
	else if (!hasPattern && errors.length === 0) errors.push('query must contain at least one FIELD=value pattern');
	return errors;
}

/**
 * Tokenize and check an expert query against the field codes of the patent
 * and utility model service. A query with problems is data (`valid: false`
 * with `errors`), not a failure. Only an empty query is a failure.
 */
export function parseDpmaPatentQuery(query: string): DpmaResult<DpmaParsedQuery> {
	if (query.trim() === '') return { ok: false, error: { kind: 'bad_input', message: 'The expert query is empty.' } };
	const tokens = tokenize(query);
	const errors = validate(tokens);
	const fields = [...new Set(tokens.filter((token, index) => token.type === 'field' && tokens[index + 1]?.type === 'equals').map((token) => token.value))];
	return { ok: true, data: { raw: query, tokens, valid: errors.length === 0, errors, fields } };
}

/**
 * Check an expert query before a search. Gives the query back, or a
 * `bad_input` failure that names each problem.
 */
export function validateDpmaPatentQuery(query: string): DpmaResult<string> {
	const parsed = parseDpmaPatentQuery(query);
	if (!parsed.ok) return parsed;
	if (parsed.data.valid) return { ok: true, data: query };
	const { errors } = parsed.data;
	return { ok: false, error: { kind: 'bad_input', message: `The expert query is not valid: ${errors.join('; ')}` } };
}
