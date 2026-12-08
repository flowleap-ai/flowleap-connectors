/**
 * Generate cache key from endpoint and params: `<endpoint>:<md5 of the JSON params>`.
 * Byte-identical to the backend's historical `getCacheKey`, so entries written
 * before the extraction keep their keys.
 */
export declare function getCacheKey(endpoint: string, params: unknown): string;
//# sourceMappingURL=cache-key.d.ts.map