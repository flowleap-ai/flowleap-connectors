import { describe, expect, it } from 'vitest';
import { publicationLookup } from './publication.js';

describe('publicationLookup', () => {
	it('reads a JP era-year number with the era letter in the OPS path', () => {
		// OPS answers the search pn=JPH11101709 with docId JPH11101709.A.
		expect(publicationLookup('JPH11101709A')).toEqual({
			docId: 'JPH11101709A',
			path: 'docdb/JP.H11101709.A',
			kind: 'A',
		});
		expect(publicationLookup('JPH11101709.A').path).toBe('docdb/JP.H11101709.A');
		expect(publicationLookup('JPH11101709').path).toBe('epodoc/JPH11101709');
	});

	it('still answers 422 for a number it cannot read', () => {
		expect(() => publicationLookup('JPD11101709A')).toThrow(/Invalid publication number/);
	});
});
