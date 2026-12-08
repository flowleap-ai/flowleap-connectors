/**
 * The hint for a register query that answered 0, or undefined when the query
 * uses no role-specific name index (nothing to suggest).
 *
 * Safe rewrite: every `role=value` term becomes `nm=value`; the rest of the
 * CQL (and/or/not, parentheses, date terms) is kept as it is. A quoted
 * "First Last" value is suggested surname-first, with the surname alone as
 * the alternative, because the register stores names surname-first. When a
 * role index is present but the rewrite cannot be trusted (unbalanced
 * quotes, an operator other than `=`), the hint names `nm=` without a
 * rewritten query.
 */
export declare function registerZeroHitHint(query: string): string | undefined;
//# sourceMappingURL=register-hint.d.ts.map