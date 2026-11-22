/*---------------------------------------------------------------------------------------------
 *  Hint for `any` on a name index in an EPO OPS CQL query: `pa any "sonavi labs"`
 *  matches every applicant with "labs" in the name. Pure read of the CQL, no
 *  upstream call.
 *--------------------------------------------------------------------------------------------*/

import { describe, expect, it } from 'vitest';
import { nameAnyHint } from './name-any-hint.js';

describe('nameAnyHint', () => {
	it('names the two correct forms for `any` with two or more words on pa', () => {
		expect(nameAnyHint('pa any "sonavi labs"')).toBe(
			'pa any "sonavi labs" matches a document that has ANY ONE of these words in the name, ' +
				'so a legal-form word (Inc, Labs, Co, Ltd) matches thousands of companies and `total` is too high. ' +
				'For a name, use pa="sonavi labs" or pa all "sonavi labs" (all the words).'
		);
	});

	it('reads the in and ia indexes, any case, inside a compound query', () => {
		expect(nameAnyHint('ti=cough and IN ANY "smith john"')).toContain('in="smith john"');
		expect(nameAnyHint('(ia any "hyfe inc") and pd>=2020')).toContain('ia all "hyfe inc"');
	});

	it('says nothing for `=` and `all`', () => {
		expect(nameAnyHint('pa="sonavi labs"')).toBeUndefined();
		expect(nameAnyHint('pa all "sonavi labs"')).toBeUndefined();
		expect(nameAnyHint('pa=siemens and ti="battery separator"')).toBeUndefined();
	});

	it('says nothing for `any` with one word: it is the same query as `=`', () => {
		expect(nameAnyHint('pa any "siemens"')).toBeUndefined();
		expect(nameAnyHint('pa any siemens')).toBeUndefined();
	});

	it('says nothing for `any` on an index that is not a name', () => {
		expect(nameAnyHint('cpc any "H01M50/20 H01M10/05"')).toBeUndefined();
		expect(nameAnyHint('(ti=battery) and pn any "EP WO"')).toBeUndefined();
		expect(nameAnyHint('spa any "a b"')).toBeUndefined();
	});

	it('does not read a word inside a quoted value as an index', () => {
		expect(nameAnyHint('ti="in any case"')).toBeUndefined();
		expect(nameAnyHint('ti="pa any "')).toBeUndefined();
	});
});
