import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseInpiSearch } from './index.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

describe('the parser of an INPI search answer', () => {
	it('reads the total and each hit with its fields, and the mark of each hit', async () => {
		expect(await parseInpiSearch(fixture('SEARCH_MARKED.xml'), { expect: 'synthetic' })).toEqual({
			ok: true,
			data: {
				count: 2,
				hits: [
					{ documentId: 'FR9990042', synthetic: 'inpi-double', fields: { PUBN: ['FR9990042'], DEPD: ['20230905'], TIT: ['VANNE SYNTHETIQUE A DOUBLE SIEGE'] } },
					{ documentId: 'FR9990043', synthetic: 'inpi-double', fields: { PUBN: ['FR9990043'], DEPD: ['20240110'], CPC: ['F16K 1/00', 'F16K 5/00'] } },
				],
			},
		});
	});

	it('returns no hit when one hit among marked ones has no mark', async () => {
		expect(await parseInpiSearch(fixture('SEARCH_ONE_UNMARKED.xml'), { expect: 'synthetic' })).toEqual({
			ok: false,
			error: { kind: 'synthetic-mark-missing', message: expect.any(String) },
		});
	});

	it('refuses a hit with another value of the mark', async () => {
		const answer = fixture('SEARCH_MARKED.xml').replace('flowleap-synthetic="inpi-double"', 'flowleap-synthetic="Inpi-Double"');
		expect(await parseInpiSearch(answer, { expect: 'synthetic' })).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-unknown' } });
	});

	it('refuses marked hits when real data is expected, and reads unmarked hits as real', async () => {
		expect(await parseInpiSearch(fixture('SEARCH_MARKED.xml'), { expect: 'real' })).toMatchObject({ ok: false, error: { kind: 'synthetic-mark-in-real-data' } });
		const real = await parseInpiSearch(fixture('SEARCH_UNMARKED.xml'), { expect: 'real' });
		expect(real).toMatchObject({ ok: true, data: { count: 2, hits: [{ documentId: 'FR9990042', synthetic: null }, { documentId: 'FR9990043', synthetic: null }] } });
	});

	it('gives fixed error messages: never a value of INPI\'s answer, such as a documentId', async () => {
		const answers = [
			fixture('SEARCH_ONE_UNMARKED.xml').replaceAll('FR9990043', 'FR-FROM-INPI-77'),
			fixture('SEARCH_MARKED.xml').replaceAll('FR9990042', 'FR-FROM-INPI-77').replace('flowleap-synthetic="inpi-double"', 'flowleap-synthetic="other"'),
		];
		for (const [answer, expectation] of [
			[answers[0]!, 'synthetic'],
			[answers[1]!, 'synthetic'],
			[answers[1]!, 'real'],
		] as const) {
			const result = await parseInpiSearch(answer, { expect: expectation });
			expect(result.ok).toBe(false);
			expect(JSON.stringify(result)).not.toContain('FR-FROM-INPI-77');
			expect(JSON.stringify(result)).not.toContain('other');
		}
	});

	it('calls an answer that is not a search answer malformed', async () => {
		expect(await parseInpiSearch('<html>nope</html>', { expect: 'real' })).toMatchObject({ ok: false, error: { kind: 'malformed' } });
		expect(await parseInpiSearch('not xml', { expect: 'real' })).toMatchObject({ ok: false, error: { kind: 'malformed' } });
	});
});
