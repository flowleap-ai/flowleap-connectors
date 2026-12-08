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
export declare const DPMA_PATENT_FIELDS: Readonly<Record<string, DpmaQueryField>>;
/** The field of a code, or undefined. Codes are case sensitive. */
export declare function dpmaPatentField(code: string): DpmaQueryField | undefined;
/** The Boolean operators of an expert query, in English and in German. */
export declare const DPMA_BOOLEAN_OPERATORS: readonly ["AND", "OR", "NOT", "UND", "ODER", "NICHT"];
/** The comparisons between a field and its value. */
export declare const DPMA_COMPARISON_OPERATORS: readonly ["=", ">=", "<=", ">", "<"];
/** True for a Boolean operator: AND, OR, NOT, UND, ODER, NICHT, in any case. */
export declare function isDpmaQueryOperator(value: string): boolean;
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
/**
 * Tokenize and check an expert query against the field codes of the patent
 * and utility model service. A query with problems is data (`valid: false`
 * with `errors`), not a failure. Only an empty query is a failure.
 */
export declare function parseDpmaPatentQuery(query: string): DpmaResult<DpmaParsedQuery>;
/**
 * Check an expert query before a search. Gives the query back, or a
 * `bad_input` failure that names each problem.
 */
export declare function validateDpmaPatentQuery(query: string): DpmaResult<string>;
//# sourceMappingURL=query.d.ts.map