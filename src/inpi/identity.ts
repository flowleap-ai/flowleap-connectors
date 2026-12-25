/**
 * The identity that the INPI API client sends in `x-forwarded-for`
 * (ADR 0043 decision 14). Two kinds, never mixed:
 *
 * - a `SyntheticIdentity`, made only for the INPI double in development or
 *   test, with an address of a range reserved for documentation (RFC 5737,
 *   RFC 3849), so that it can never be the address of a person;
 * - a `ValidatedIdentity`, the identity of production. No code can make one
 *   yet: how it is made is decided after INPI answers and a review of privacy.
 *
 * The authentication client takes no identity. The package reads no
 * environment: the caller says which endpoint and which run it is.
 */
import { BlockList, isIP } from 'node:net';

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

export class InpiIdentityError extends Error {
	override readonly name = 'InpiIdentityError';
}

const DOCUMENTATION = new BlockList();
DOCUMENTATION.addSubnet('192.0.2.0', 24, 'ipv4');
DOCUMENTATION.addSubnet('198.51.100.0', 24, 'ipv4');
DOCUMENTATION.addSubnet('203.0.113.0', 24, 'ipv4');
DOCUMENTATION.addSubnet('2001:db8::', 32, 'ipv6');

/**
 * Whether an address is in a range reserved for documentation
 * (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`,
 * an IPv4-mapped IPv6 address included), another address, or no address.
 */
export function classifyInpiIdentityAddress(address: string): 'documentation' | 'other' | 'invalid' {
	const family = isIP(address);
	if (family === 0) return 'invalid';
	return DOCUMENTATION.check(address, family === 4 ? 'ipv4' : 'ipv6') ? 'documentation' : 'other';
}

/** The synthetic identities this module made. A look-alike object, or a copy, is not in it. */
const issued = new WeakSet<object>();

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
export function identityRefusal(identity: InpiIdentity | undefined): InpiIdentityRefusal | null {
	if (!identity || typeof identity !== 'object') return 'no-identity';
	if (identity.kind === 'synthetic') return issued.has(identity) ? null : 'not-issued';
	if (identity.kind !== 'validated') return 'no-identity';
	const range = classifyInpiIdentityAddress(identity.address);
	if (range === 'invalid') return 'invalid-address';
	if (range === 'documentation') return 'documentation-address';
	return 'production-disabled';
}

/** A synthetic identity, for the INPI double in development or test only. It is frozen. */
export function createSyntheticIdentity(options: { endpoint: InpiEndpoint; runKind: InpiRunKind; address: string }): SyntheticIdentity {
	if (options.endpoint !== 'double') throw new InpiIdentityError('A synthetic identity is only for the INPI double.');
	if (options.runKind !== 'development' && options.runKind !== 'test') {
		throw new InpiIdentityError('A synthetic identity is only for development or test.');
	}
	if (classifyInpiIdentityAddress(options.address) !== 'documentation') {
		throw new InpiIdentityError('A synthetic identity needs an address of a range reserved for documentation.');
	}
	const identity: SyntheticIdentity = Object.freeze({ kind: 'synthetic', address: options.address });
	issued.add(identity);
	return identity;
}
