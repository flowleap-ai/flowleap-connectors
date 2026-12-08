import { z, type ZodType } from 'zod';
/** "100" becomes 100. A value that is not a decimal number as text is given back unchanged. */
export declare function numberFromText(value: unknown): unknown;
/** "true" and "false" become the boolean. All other values are given back unchanged. */
export declare function booleanFromText(value: unknown): unknown;
/** A number input that also accepts the number as a string. The JSON Schema is that of `schema`. */
export declare function lenientNumber<S extends ZodType>(schema: S): z.ZodPreprocess<S, unknown>;
/** A boolean input that also accepts "true" and "false". The JSON Schema is that of `schema`. */
export declare function lenientBoolean<S extends ZodType>(schema: S): z.ZodPreprocess<S, unknown>;
//# sourceMappingURL=lenient-input.d.ts.map