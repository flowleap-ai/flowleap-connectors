/**
 * Run `fn` with a fresh cache-visibility collector and report the collapsed
 * verdict: `undefined` when nothing was recorded, otherwise the AND of every
 * recorded read.
 */
export declare function runWithCacheVisibility<T>(fn: () => Promise<T>): Promise<{
    result: T;
    cached: boolean | undefined;
}>;
/**
 * Record one provider read's cache verdict. No-op outside a
 * runWithCacheVisibility scope (legacy routes report `cached` their own way).
 */
export declare function recordCacheRead(cached: boolean): void;
//# sourceMappingURL=cache-visibility.d.ts.map