/** The longest line that can be one formula token ("0.0025", "max", "arctan", "∑"). */
export declare const MATH_TOKEN_MAX_CHARS = 10;
/** The smallest number of token lines that make a formula. */
export declare const MATH_RUN_MIN_TOKENS = 3;
/** Put formula tokens on one line: one space between tokens, none inside brackets or before a comma. */
export declare function joinMathTokens(tokens: readonly string[]): string;
/**
 * Replace each MathML formula that still has its markup with its tokens on one
 * line: `<math><mi>x</mi><mo>=</mo><mn>1</mn></math>` → `x = 1`. Text without
 * such markup comes back as it is.
 */
export declare function inlineMathMarkup(text: string): string;
/**
 * Join each run of formula token lines (see the file header) into one inline
 * string, and put it at the end of the text line before it. No line starts
 * with formula text after this, so a formula that starts with a number is not
 * read as the start of a claim. Text without such a run comes back as it is.
 */
export declare function inlineMathRuns(text: string): string;
/** Both steps, for claim text from a source that can have either form. */
export declare function inlineMath(text: string): string;
//# sourceMappingURL=math-text.d.ts.map