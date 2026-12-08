/*---------------------------------------------------------------------------------------------
 *  Number and boolean inputs that also accept their string form.
 *
 *  A client can hold an OLD tool list. When that list does not declare an
 *  input, the client has no type for it and sends the value as a string:
 *  `cited_limit: "100"` answered INVALID_INPUT "expected number, received
 *  string" (measured on the hosted MCP server, 2026-11-22).
 *
 *  The two helpers here convert ONLY a string that is that value written as
 *  text ("100", "-3", "true", "false"), then the schema given does its usual
 *  checks (int, min, max, default). All other strings ("abc", "1.5x", "")
 *  reach the schema unchanged and fail as before.
 *
 *  The published JSON Schema does not change: `z.toJSONSchema` writes the
 *  schema that is given (the output side of the pipe), so an input stays
 *  `type: "integer"`, `"number"` or `"boolean"` with the same limits, default
 *  and description. Give the COMPLETE schema, with its default and its
 *  description, as the argument.
 *--------------------------------------------------------------------------------------------*/
import { z } from 'zod';
/** A decimal number written as text: an optional sign, digits, an optional fraction. */
const DECIMAL_TEXT = /^[+-]?\d+(\.\d+)?$/;
/** "100" becomes 100. A value that is not a decimal number as text is given back unchanged. */
export function numberFromText(value) {
    if (typeof value !== 'string')
        return value;
    const text = value.trim();
    return DECIMAL_TEXT.test(text) ? Number(text) : value;
}
/** "true" and "false" become the boolean. All other values are given back unchanged. */
export function booleanFromText(value) {
    if (typeof value !== 'string')
        return value;
    const text = value.trim().toLowerCase();
    if (text === 'true')
        return true;
    if (text === 'false')
        return false;
    return value;
}
/** A number input that also accepts the number as a string. The JSON Schema is that of `schema`. */
export function lenientNumber(schema) {
    return z.preprocess(numberFromText, schema);
}
/** A boolean input that also accepts "true" and "false". The JSON Schema is that of `schema`. */
export function lenientBoolean(schema) {
    return z.preprocess(booleanFromText, schema);
}
//# sourceMappingURL=lenient-input.js.map