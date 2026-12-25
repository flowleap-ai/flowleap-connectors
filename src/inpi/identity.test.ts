import { describe, expect, expectTypeOf, it } from 'vitest';
import * as inpi from './index.js';
import { classifyInpiIdentityAddress, createSyntheticIdentity, InpiIdentityError, type ValidatedIdentity } from './index.js';
import { identityRefusal, type InpiIdentity } from './identity.js';

const DOCUMENTATION_BOUNDS = ['192.0.2.0', '192.0.2.255', '198.51.100.0', '198.51.100.255', '203.0.113.0', '203.0.113.255', '2001:db8::', '2001:db8:ffff:ffff:ffff:ffff:ffff:ffff'];
const OUTSIDE = ['192.0.1.255', '192.0.3.0', '198.51.99.255', '198.51.101.0', '203.0.112.255', '203.0.114.0', '2001:db7:ffff::', '2001:db9::', '8.8.8.8', '10.0.0.1'];
const INVALID = ['', ' 192.0.2.1', '192.0.2.1%eth0', '192.0.2', 'example.org'];
/** A validated identity can only be forged in a test: the package gives no way to make one in C1. */
const forgedValidated = (address: string) => ({ kind: 'validated', address }) as unknown as ValidatedIdentity;

describe('the identities of the INPI API client (ADR 0043 decision 14)', () => {
	it('makes a synthetic identity only for the double, in development or test', () => {
		for (const runKind of ['development', 'test'] as const) {
			expect(createSyntheticIdentity({ endpoint: 'double', runKind, address: '192.0.2.10' })).toEqual({ kind: 'synthetic', address: '192.0.2.10' });
		}
	});

	it('refuses a synthetic identity with the production endpoint or in production', () => {
		expect(() => createSyntheticIdentity({ endpoint: 'production', runKind: 'test', address: '192.0.2.10' })).toThrow(InpiIdentityError);
		expect(() => createSyntheticIdentity({ endpoint: 'double', runKind: 'production', address: '192.0.2.10' })).toThrow(InpiIdentityError);
		expect(() => createSyntheticIdentity({ endpoint: 'production', runKind: 'production', address: '192.0.2.10' })).toThrow(InpiIdentityError);
	});

	it('refuses a synthetic identity whose address could be a real one', () => {
		expect(() => createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '8.8.8.8' })).toThrow(InpiIdentityError);
		expect(() => createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: 'not an address' })).toThrow(InpiIdentityError);
	});

	it('classifies each range reserved for documentation, at its bounds', () => {
		for (const address of [
			'192.0.2.0',
			'192.0.2.255',
			'198.51.100.0',
			'198.51.100.255',
			'203.0.113.0',
			'203.0.113.255',
			'2001:db8::',
			'2001:db8:ffff:ffff:ffff:ffff:ffff:ffff',
			'2001:0DB8::1',
			'::ffff:192.0.2.5',
		]) {
			expect(classifyInpiIdentityAddress(address), address).toBe('documentation');
		}
		for (const address of ['192.0.1.255', '192.0.3.0', '198.51.99.255', '198.51.101.0', '203.0.112.255', '203.0.114.0', '2001:db7:ffff::', '2001:db9::', '8.8.8.8']) {
			expect(classifyInpiIdentityAddress(address), address).toBe('other');
		}
		for (const address of ['', ' 192.0.2.1', '192.0.2.1%eth0', '192.0.2', 'example.org']) {
			expect(classifyInpiIdentityAddress(address), address).toBe('invalid');
		}
	});

	it('gives no way to make a validated identity in C1', () => {
		const constructors = Object.keys(inpi).filter((name) => /validated/i.test(name));
		expect(constructors).toEqual([]);
		// A plain object with the right fields is not a validated identity.
		expectTypeOf({ kind: 'validated' as const, address: '203.0.113.1' }).not.toMatchTypeOf<ValidatedIdentity>();
	});

	it('refuses every production identity in C1: no approved constructor exists', () => {
		for (const address of ['8.8.8.8', '2a00:1450::1']) expect(identityRefusal(forgedValidated(address)), address).toBe('production-disabled');
	});

	it('keeps the production rule on addresses: each documentation range and any invalid address is refused for its own reason', () => {
		for (const address of DOCUMENTATION_BOUNDS) expect(identityRefusal(forgedValidated(address)), address).toBe('documentation-address');
		for (const address of INVALID) expect(identityRefusal(forgedValidated(address)), JSON.stringify(address)).toBe('invalid-address');
	});

	it('makes a synthetic identity for each documentation range, at its bounds, and accepts it', () => {
		for (const address of DOCUMENTATION_BOUNDS) {
			const identity = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address });
			expect(identityRefusal(identity), address).toBeNull();
		}
	});

	it('gives no accepted synthetic identity for an address outside the documentation ranges, or an invalid one', () => {
		for (const address of [...OUTSIDE, ...INVALID]) {
			expect(() => createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address }), JSON.stringify(address)).toThrow(InpiIdentityError);
			expect(identityRefusal({ kind: 'synthetic', address } as InpiIdentity), JSON.stringify(address)).not.toBeNull();
		}
	});

	it('accepts a synthetic identity only when createSyntheticIdentity made it', () => {
		const issued = createSyntheticIdentity({ endpoint: 'double', runKind: 'test', address: '192.0.2.10' });
		for (const lookAlike of [{ kind: 'synthetic', address: '192.0.2.10' }, { ...issued }, Object.create(issued)] as InpiIdentity[]) {
			expect(identityRefusal(lookAlike)).toBe('not-issued');
		}
		expect(identityRefusal(undefined)).toBe('no-identity');
		expect(identityRefusal({ kind: 'other', address: '192.0.2.10' } as unknown as InpiIdentity)).toBe('no-identity');
	});
});
