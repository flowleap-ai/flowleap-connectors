// The cases of this file come from numbers_test.go of the Go client
// github.com/patent-dev/dpma-connect-plus (MIT licence, Copyright (c)
// Funktionslust GmbH / patent.dev, commit 98bb7f7).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	classifyDpmaRegisteredNumber,
	dpmaPublicationNumbersMatch,
	isDpmaRegisteredNumber,
	normalizeDpmaPublicationDocNumber,
	parseDpmaPublicationNumber,
} from './numbers.js';
import { parseDpmaHitList, parseDpmaRegisterRecord } from './wire.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

async function record(name: string) {
	const parsed = await parseDpmaRegisterRecord(fixture(name));
	if (!parsed.ok) throw new Error(parsed.error.message);
	return parsed.data;
}

describe('classifyDpmaRegisteredNumber', () => {
	it.each([
		['patent_search.xml', '82337144', 'G 82 33 714.4', { system: 'DE', country: 'DE' }],
		['patent_search.xml', '27258373', 'P 27 25 837.3', { system: 'DE', country: 'DE' }],
		['patent_search_limited.xml', 'DD136869', '136 869', { system: 'DD', country: 'DD' }],
		['patent_search_limited.xml', 'DD137459', '137 459', { system: 'DD', country: 'DD' }],
		['patent_search_ep.xml', 'E247834666', '24 78 3466.6', { system: 'EP', country: 'EP' }],
		['patent_search_pct.xml', 'CN2019089592', 'PCT/CN2019/089592', { system: 'PCT', country: 'WO', receivingOffice: 'CN' }],
	])('%s: classifies the hit %s', async (name, leading, registered, numberClass) => {
		const parsed = await parseDpmaHitList(fixture(name));
		if (!parsed.ok) throw new Error(parsed.error.message);
		const hit = parsed.data.hits.find((entry) => entry.leadingRegisteredNumber === leading);
		expect(hit?.registeredNumber).toBe(registered);
		expect(hit?.numberClass).toEqual(numberClass);
		expect(classifyDpmaRegisteredNumber(leading)).toEqual(numberClass);
	});

	it('gives the country that the register record states itself', async () => {
		expect(classifyDpmaRegisteredNumber('E247834666')?.country).toBe((await record('patent_info_ep_application.xml')).applicationReferences[0]?.country);
		expect(classifyDpmaRegisteredNumber('CN2019089592')?.country).toBe((await record('patent_info_pct.xml')).applicationReferences[0]?.country);
		expect(classifyDpmaRegisteredNumber('DD136869')?.country).toBe((await record('patent_info_dd.xml')).publications[0]?.country);
		expect(classifyDpmaRegisteredNumber('100273602')?.country).toBe((await record('patent_info.xml')).applicationReferences[0]?.country);
	});

	it('does not guess a form that the recordings do not have', () => {
		for (const value of ['', 'PCT/CN2019/089592', '24 78 3466.6', 'E', 'DE10027362C2', 'X123']) {
			expect(classifyDpmaRegisteredNumber(value)).toBeUndefined();
		}
	});
});

describe('isDpmaRegisteredNumber', () => {
	it('accepts digits, and E with digits', () => {
		for (const value of ['100273629', '1120190012347', 'E247834666', 'e247834666', ' 100273602 ']) expect(isDpmaRegisteredNumber(value)).toBe(true);
	});

	it('refuses a publication number and other forms', () => {
		// A PCT number such as CN2019089592 has the form of a publication number. Only a search hit gives it.
		for (const value of ['', 'E', 'DE10027362C2', 'EP4780303A1', 'CN2019089592', '10 2019 105 526.1']) expect(isDpmaRegisteredNumber(value)).toBe(false);
	});
});

describe('parseDpmaPublicationNumber', () => {
	it('reads the combined form of published documents and citations', async () => {
		const dd = await record('patent_info_dd.xml');
		const related = await record('patent_info_de_related_documents.xml');
		const recorded = [...dd.events.flatMap((event) => event.publishedDocuments), ...related.citations.map((citation) => citation.docNumber ?? '')];
		const expected: Record<string, unknown> = {
			DD000000136869A1: { country: 'DD', number: '136869', kind: 'A1' },
			DD000000136869B1: { country: 'DD', number: '136869', kind: 'B1' },
			EP000001463074A1: { country: 'EP', number: '1463074', kind: 'A1' },
			DE102019103531A1: { country: 'DE', number: '102019103531', kind: 'A1' },
		};
		for (const value of Object.keys(expected)) expect(recorded).toContain(value);
		for (const [value, parts] of Object.entries(expected)) expect(parseDpmaPublicationNumber(value)).toEqual(parts);
	});

	it('reads the forms a person writes', () => {
		expect(parseDpmaPublicationNumber('de 100 27 360 a1')).toEqual({ country: 'DE', number: '10027360', kind: 'A1' });
		expect(parseDpmaPublicationNumber('EP4780303')).toEqual({ country: 'EP', number: '4780303' });
		expect(parseDpmaPublicationNumber('10027360')).toEqual({ number: '10027360' });
		expect(parseDpmaPublicationNumber('DE102019200907A1')).toEqual({ country: 'DE', number: '102019200907', kind: 'A1' });
	});

	it('reads the WO form with a slash', () => {
		for (const value of ['WO2020/001234A1', 'WO 2020/001234 A1', 'wo2020/001234a1']) {
			expect(parseDpmaPublicationNumber(value)).toEqual({ country: 'WO', number: '2020001234', kind: 'A1' });
		}
		expect(parseDpmaPublicationNumber('WO 2020/1234')).toEqual({ country: 'WO', number: '2020001234' });
		expect(dpmaPublicationNumbersMatch({ country: 'WO', number: '2020001234' }, 'WO2020/001234A1')).toBe(true);
		for (const value of ['DE2020/001234A1', 'WO20/001234', 'WO2020/1234567', 'WO2020/']) expect(parseDpmaPublicationNumber(value)).toBeUndefined();
	});

	it('refuses a value that is not a publication number', () => {
		for (const value of ['', 'DE', 'PCT/CN2019/089592', '10 2019 003 253.5', 'DE10027360A12', 'DENOTREAL']) {
			expect(parseDpmaPublicationNumber(value)).toBeUndefined();
		}
	});
});

describe('normalizeDpmaPublicationDocNumber', () => {
	it('removes the zeros that the register puts in front', () => {
		expect(normalizeDpmaPublicationDocNumber('000010027360')).toBe('10027360');
		expect(normalizeDpmaPublicationDocNumber('112019001234')).toBe('112019001234');
		expect(normalizeDpmaPublicationDocNumber(' 000 ')).toBe('0');
		expect(normalizeDpmaPublicationDocNumber('')).toBe('');
	});
});

describe('dpmaPublicationNumbersMatch', () => {
	it.each([
		['patent_info.xml', '000010027360', 'A1', 'DE10027360A1', true],
		['patent_info.xml', '000010027360', 'A1', 'de 100 27 360 a1', true],
		['patent_info.xml', '000010027360', 'A1', 'DE10027360', true],
		['patent_info.xml', '000010027360', 'A1', '10027360', true],
		['patent_info.xml', '000010027360', 'A1', 'DE000010027360A1', true],
		['patent_info.xml', '000010027360', 'A1', 'DE10027360B4', false],
		['patent_info.xml', '000010027360', 'A1', 'DE10027362A1', false],
		['patent_info.xml', '000010027360', 'A1', 'EP10027360A1', false],
		['patent_info.xml', '000010027360', 'A1', 'DE1002736A1', false],
		['patent_info_de_pct_national.xml', '112019001234', 'T5', 'DE112019001234T5', true],
		['patent_info_de_related_documents.xml', '102019003253', 'A1', 'DE102019003253A1', true],
		['patent_info_dd.xml', '000000136869', 'A1', 'DD136869A1', true],
		['patent_info_dd.xml', '000000136869', 'B1', 'DD136869B1', true],
		['patent_info_dd.xml', '000000136869', 'B1', 'DD136869A1', false],
		['patent_info_dd.xml', '000000136869', 'B1', 'DE136869', false],
	])('%s: %s %s against %s is %s', async (name, number, kind, requested, expected) => {
		const publication = (await record(name)).publications.find((entry) => entry.number === number && entry.kind === kind);
		expect(publication).toBeDefined();
		expect(dpmaPublicationNumbersMatch(publication!, requested)).toBe(expected);
	});

	it('matches the EP and WO publications that the register lists without a kind code', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		const matchOf = (requested: string) =>
			granted.regionalPublications.filter((ref) => dpmaPublicationNumbersMatch(ref, requested)).map((ref) => `${ref.country} ${ref.number}`);
		expect(matchOf('EP3500000B1')).toEqual(['EP 3500000']);
		expect(matchOf('EP 3 500 000')).toEqual(['EP 3500000']);
		expect(matchOf('WO2018053814A1')).toEqual(['WO 2018053814']);
		for (const requested of ['EP350000', 'WO3500000', 'EP2018053814']) expect(matchOf(requested)).toEqual([]);
	});
});
