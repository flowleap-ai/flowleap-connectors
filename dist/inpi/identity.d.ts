export type InpiEndpoint = 'double' | 'production';
export type InpiRunKind = 'development' | 'test' | 'production';
export interface SyntheticIdentity {
    readonly kind: 'synthetic';
    readonly address: string;
}
declare const validatedIdentity: unique symbol;
/** The identity of production. Its brand is not exported, so no plain object is one. */
export interface ValidatedIdentity {
    readonly kind: 'validated';
    readonly address: string;
    readonly [validatedIdentity]: true;
}
export type InpiIdentity = SyntheticIdentity | ValidatedIdentity;
export declare class InpiIdentityError extends Error {
    readonly name = "InpiIdentityError";
}
/**
 * Whether an address is in a range reserved for documentation
 * (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`,
 * an IPv4-mapped IPv6 address included), another address, or no address.
 */
export declare function classifyInpiIdentityAddress(address: string): 'documentation' | 'other' | 'invalid';
/** Why the API client refuses an identity. */
export type InpiIdentityRefusal = 'no-identity' | 'not-issued' | 'invalid-address' | 'documentation-address' | 'production-disabled';
/**
 * @internal The one check of an identity before a request: null when it may be
 * sent, else why not. Not exported by the subpath.
 *
 * - A synthetic identity is accepted only when {@link createSyntheticIdentity}
 *   made it; that function already refuses any address outside the ranges
 *   reserved for documentation.
 * - A validated identity must have an address outside those ranges. Then, in
 *   C1, every one is refused: no approved constructor exists (ADR 0043
 *   decision 14). The address rule comes first, so that it is still checked,
 *   and seen, while the C1 refusal stands.
 */
export declare function identityRefusal(identity: InpiIdentity | undefined): InpiIdentityRefusal | null;
/** A synthetic identity, for the INPI double in development or test only. It is frozen. */
export declare function createSyntheticIdentity(options: {
    endpoint: InpiEndpoint;
    runKind: InpiRunKind;
    address: string;
}): SyntheticIdentity;
export {};
//# sourceMappingURL=identity.d.ts.map