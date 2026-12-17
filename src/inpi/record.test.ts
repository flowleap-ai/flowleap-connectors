import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { parseInpiRecord, type InpiRecord } from './index.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

describe('the parser of an INPI record (<fr-patent-document>)', () => {
	it('reads the numbers, the dates, the title, the parties and the register entries of a marked record', async () => {
		const xml = fixture('FR_MARKED.xml');
		const result = await parseInpiRecord(xml, { expect: 'synthetic' });
		expect(result).toEqual({
			ok: true,
			data: {
				synthetic: 'inpi-double',
				publication: { country: 'FR', number: '9990042', kind: 'A1', date: '20250314', bopi: '2025-11', nature: 'Demande française' },
				application: { country: 'FR', number: '2509042', date: '20230905' },
				currentKind: 'B1',
				familyId: '90000042',
				title: 'VANNE SYNTHETIQUE A DOUBLE SIEGE',
				parties: {
					applicants: ['EXEMPLE HYDRAULIQUE SAS'],
					inventors: ['CAMILLE EXEMPLE'],
					agents: ['CABINET FICTIF'],
					owners: ['NOUVEAU TITULAIRE FICTIF SA'],
				},
				life: [
					{ tag: 'fr-date-availability', date: '20250314' },
					{ tag: 'fr-inscription', registeredNumber: '990042', date: '20251020', code: 'TO', label: 'Transmission totale de propriété', bopi: '2025-43' },
				],
				xml,
			},
		});
	});
});

describe('the synthetic mark of a record (ADR 0043 T20)', () => {
	const withMark = (value: string) => fixture('FR_MARKED.xml').replace('flowleap-synthetic="inpi-double"', `flowleap-synthetic="${value}"`);

	it('refuses an unmarked record when a synthetic one is expected, and returns no record', async () => {
		const result = await parseInpiRecord(fixture('FR_UNMARKED.xml'), { expect: 'synthetic' });
		expect(result).toEqual({ ok: false, error: { kind: 'synthetic-mark-missing', message: expect.any(String) } });
	});

	it('does not take a comment for the mark', async () => {
		const result = await parseInpiRecord(fixture('FR_MARK_ONLY_IN_COMMENT.xml'), { expect: 'synthetic' });
		expect(result).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-missing' } });
	});

	it('refuses any value other than inpi-double, written exactly', async () => {
		for (const value of ['INPI-double', ' inpi-double', 'inpi-double ', 'other', '']) {
			const result = await parseInpiRecord(withMark(value), { expect: 'synthetic' });
			expect(result, JSON.stringify(value)).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-unknown' } });
		}
	});

	it('refuses a marked record when real data is expected', async () => {
		expect(await parseInpiRecord(fixture('FR_MARKED.xml'), { expect: 'real' })).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-in-real-data' } });
		expect(await parseInpiRecord(withMark('other'), { expect: 'real' })).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-in-real-data' } });
	});

	it('reads an unmarked record as real data, with synthetic null', async () => {
		const result = await parseInpiRecord(fixture('FR_UNMARKED.xml'), { expect: 'real' });
		expect(result).toMatchObject({ ok: true, data: { synthetic: null, publication: { number: '9990042' } } });
	});

	it('types the mark as inpi-double or null only', () => {
		expectTypeOf<InpiRecord['synthetic']>().toEqualTypeOf<'inpi-double' | null>();
	});
});
