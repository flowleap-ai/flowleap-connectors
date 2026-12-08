export declare class InvalidRangeError extends Error {
}
/** Single source of the "start-end" range rules (regex, ordering, max 100). */
export declare function parseCitationsRange(rangeParam: string): {
    start: number;
    end: number;
};
//# sourceMappingURL=citations-range.d.ts.map