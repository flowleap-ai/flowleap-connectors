export type DetectedPatentProvider = 'epo_ops' | 'uspto' | 'unknown';
/** Uppercase and strip whitespace, commas, slashes and hyphens. */
export declare function normalizePatentNumber(input: string): string;
/**
 * Best-effort provider detection from a patent/application number.
 * - `US…` prefixes and bare 7-8 digit numbers → USPTO
 * - any other two-letter country prefix (EP, WO, DE, JP, …) → EPO OPS
 */
export declare function detectPatentProvider(input: string): DetectedPatentProvider;
//# sourceMappingURL=provider.d.ts.map