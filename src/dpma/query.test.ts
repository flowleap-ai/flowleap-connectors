// The cases of this file come from query/query_test.go of the Go client
// github.com/patent-dev/dpma-connect-plus (MIT licence, Copyright (c)
// Funktionslust GmbH / patent.dev, commit 98bb7f7). Only the patent service
// is in scope: the design and trade mark cases are not ported.

import { describe, expect, it } from 'vitest';
import { DPMA_PATENT_FIELDS, dpmaPatentField, isDpmaQueryOperator, parseDpmaPatentQuery, validateDpmaPatentQuery } from './query.js';

function errorsOf(query: string): readonly string[] {
	const parsed = parseDpmaPatentQuery(query);
	return parsed.ok ? parsed.data.errors : [parsed.error.message];
}

describe('parseDpmaPatentQuery: valid queries', () => {
	it.each([
		'TI=Elektrofahrzeug',
		'TI=Elektrofahrzeug AND INH=Siemens',
		'TI=Motor OR TI=Antrieb',
		'TI=Elektrofahrzeug UND INH=Siemens',
		'TI=Motor ODER TI=Antrieb',
		'TI=Elektrofahrzeug NOT INH=Siemens',
		'TI=Elektrofahrzeug NICHT INH=Siemens',
		'(TI=Motor OR TI=Antrieb) AND IC=H02K?',
		'((TI=Motor) OR (TI=Antrieb)) AND INH=Siemens',
		'INH="Siemens AG"',
		'AT>=01.01.2024',
		'PUB<=31.12.2024',
		'AT>01.01.2024',
		'PUB<31.12.2024',
		'IC=H02K?',
		'{VST=pub-offenlegungschrift UND VSTT=05.01.2011}',
		'SART=Patent AND PET=09.09.2010 AND IC=G01N?',
		'exists INH',
		'TI=Motor And INH=Siemens',
		'TI=Motor oder TI=Antrieb',
		'TI=Elektrofahrzeug Nicht INH=Siemens',
		'{VST=pub-offenlegungschrift UND VSTT=07.10.2010} UND IC=H05H?',
		'SART=schutzzertifikat UND OT=21.10.2010 UND IC=C07?',
		'{VST=ep-anmeldung-veroeffentlichung-ep-patenterteilung UND VSTT=30.06.2010} UND INH=maasland',
		'TI = Elektrofahrzeug',
		'TI =Elektrofahrzeug',
		'TI= Elektrofahrzeug',
		'TI = Motor AND INH = Siemens',
		'AT >= 01.01.2024',
		'FT<=31.12.2027 UND FG=pat-zer-jahr-12',
	])('%s', (query) => {
		expect(errorsOf(query)).toEqual([]);
		expect(validateDpmaPatentQuery(query)).toEqual({ ok: true, data: query });
	});
});

describe('parseDpmaPatentQuery: invalid queries', () => {
	it.each([
		['(TI=test', 'unclosed parentheses'],
		['TI=test)', 'unmatched closing parenthesis'],
		['{VST=test', 'unclosed braces'],
		['VST=test}', 'unmatched closing brace'],
		['hello world', 'must contain at least one FIELD=value'],
		['MARKE=test', 'unknown field'],
		['MARKE = test', 'unknown field'],
		['TI=a AND', 'cannot end with operator'],
		['TI=a And', 'cannot end with operator'],
		['AND TI=a', 'cannot start with operator'],
		['TI=a UND', 'cannot end with operator'],
		['TI=a AND OR INH=b', 'adjacent operators'],
		['TI=', 'missing value'],
		['TI= AND INH=b', 'missing value'],
		['INH="Siemens', 'unterminated quoted value'],
		['TI="AND', 'unterminated quoted value'],
	])('%s: %s', (query, message) => {
		const errors = errorsOf(query);
		expect(errors.some((error) => error.includes(message))).toBe(true);
		const validated = validateDpmaPatentQuery(query);
		expect(validated).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		if (!validated.ok) expect(validated.error.message).toContain(message);
	});

	it('refuses an empty query', () => {
		for (const query of ['', '   ']) {
			expect(parseDpmaPatentQuery(query)).toMatchObject({ ok: false, error: { kind: 'bad_input', message: 'The expert query is empty.' } });
		}
	});
});

describe('the parsed query', () => {
	it('names its fields once each, in order', () => {
		const fields = (query: string) => {
			const parsed = parseDpmaPatentQuery(query);
			return parsed.ok ? parsed.data.fields : [];
		};
		expect(fields('TI=test')).toEqual(['TI']);
		expect(fields('TI=test AND INH=Siemens OR IC=H02K')).toEqual(['TI', 'INH', 'IC']);
		expect(fields('TI=test OR TI=motor')).toEqual(['TI']);
		expect(fields('{VST=pub-offenlegungschrift UND VSTT=05.01.2011} UND IC=A47C15/00')).toEqual(['VST', 'VSTT', 'IC']);
		expect(fields('INH="Siemens AG" AND TI="electric motor"')).toEqual(['INH', 'TI']);
	});

	it('keeps the raw query and gives the tokens with their positions', () => {
		const parsed = parseDpmaPatentQuery('INH="Siemens AG" UND AT>=01.01.2024');
		if (!parsed.ok) throw new Error(parsed.error.message);
		expect(parsed.data.raw).toBe('INH="Siemens AG" UND AT>=01.01.2024');
		expect(parsed.data.valid).toBe(true);
		expect(parsed.data.tokens).toEqual([
			{ type: 'field', value: 'INH', position: 0 },
			{ type: 'equals', value: '=', position: 3 },
			{ type: 'quote', value: '"', position: 4 },
			{ type: 'value', value: 'Siemens AG', position: 5 },
			{ type: 'quote', value: '"', position: 15 },
			{ type: 'operator', value: 'UND', position: 17 },
			{ type: 'field', value: 'AT', position: 21 },
			{ type: 'equals', value: '>=', position: 23 },
			{ type: 'value', value: '01.01.2024', position: 25 },
		]);
	});
});

describe('the patent fields', () => {
	it('has the codes of the patent and utility model service', () => {
		for (const code of ['TI', 'INH', 'IC', 'AB', 'CT', 'SART', 'PN', 'FT', 'FG', 'ET', 'GBMNAT', 'VST', 'PJ']) expect(dpmaPatentField(code)).toBeDefined();
		for (const code of ['MARKE', 'ERZ', 'WKL', 'NONEXISTENT', 'ti']) expect(dpmaPatentField(code)).toBeUndefined();
		expect(dpmaPatentField('TI')).toEqual({ code: 'TI', name: 'Bezeichnung/Titel', description: 'title / designation', input: 'text' });
		expect(dpmaPatentField('FT')?.input).toBe('date');
		expect(Object.keys(DPMA_PATENT_FIELDS)).toHaveLength(80);
	});

	it('knows the Boolean operators in English and German, in any case', () => {
		for (const operator of ['AND', 'OR', 'NOT', 'UND', 'ODER', 'NICHT', 'and', 'nIcHt', 'Oder']) expect(isDpmaQueryOperator(operator)).toBe(true);
		for (const operator of ['NAND', 'XOR', 'BUT', 'WITH', '', 'exists']) expect(isDpmaQueryOperator(operator)).toBe(false);
	});
});
