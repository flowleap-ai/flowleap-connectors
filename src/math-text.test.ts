/*---------------------------------------------------------------------------------------------
 *  Formulas in claim text (./math-text.ts).
 *
 *  The token-per-line fixture is the ASSUMED form of a Google Patents claims
 *  text with a MathML formula (tags removed, line breaks kept): no production
 *  read was possible when the test was written.
 *--------------------------------------------------------------------------------------------*/

import { describe, expect, it } from 'vitest';
import { inlineMath, inlineMathMarkup, inlineMathRuns, joinMathTokens } from './math-text.js';
import { extractNumberedClaims, xmlToJson } from './ops/xml-to-json.js';

describe('joinMathTokens', () => {
	it('puts one space between tokens, none inside brackets or before a comma', () => {
		expect(joinMathTokens(['f', '(', 'x', ',', 'y', ')', '=', 'x', '+', 'y'])).toBe('f (x, y) = x + y');
	});
});

describe('inlineMathMarkup', () => {
	it('gives a MathML formula as one flat string and keeps the operators', () => {
		const text =
			'wherein <maths id="MATH-US-00001" num="00001">\n<math overflow="scroll">\n <mrow>\n  <mi>x</mi>\n  <mo>=</mo>\n' +
			'  <mfrac>\n   <mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow>\n   <mn>2</mn>\n  </mfrac>\n </mrow>\n</math>\n</maths> is the mean.';
		expect(inlineMathMarkup(text)).toBe('wherein x = a + b 2 is the mean.');
	});

	it('decodes character references in a formula', () => {
		expect(inlineMathMarkup('<math><mi>a</mi><mo>&lt;</mo><mi>b</mi><mo>&#x2264;</mo><mi>c</mi></math>').trim()).toBe('a < b ≤ c');
	});

	it('does not change text without formula markup', () => {
		const text = '1. A device with <b>a</b> sensor.\n2. The device of claim 1.';
		expect(inlineMathMarkup(text)).toBe(text);
	});
});

describe('inlineMathRuns', () => {
	const NOISY = [
		'1. A method comprising:',
		'computing a loss according to',
		'',
		' ',
		'   L',
		'   =',
		'    ',
		'     ∑',
		'     i',
		'   (',
		'   y',
		'   i',
		'   -',
		'   0.5',
		'   )',
		' ',
		'wherein y is an output; and',
		'updating the model.',
		'2. The method of claim 1, wherein the loss is positive.',
	].join('\n');

	it('joins a run of token lines to the text line before it', () => {
		expect(inlineMathRuns(NOISY)).toBe(
			[
				'1. A method comprising:',
				'computing a loss according to L = ∑ i (y i - 0.5)',
				' ',
				'wherein y is an output; and',
				'updating the model.',
				'2. The method of claim 1, wherein the loss is positive.',
			].join('\n'),
		);
	});

	it('never leaves a line that has only a formula token', () => {
		const lines = inlineMathRuns(NOISY).split('\n').map((line) => line.trim()).filter(Boolean);
		expect(lines.every((line) => line.length > 10)).toBe(true);
	});

	it('does not start a line with a formula that starts with a number', () => {
		const text = '1. A method wherein the ratio is\n2\nx\n+\n1\nand is positive.\n2. The method of claim 1.';
		expect(inlineMathRuns(text)).toBe('1. A method wherein the ratio is 2 x + 1\nand is positive.\n2. The method of claim 1.');
	});

	it('keeps a line that is a claim number, and short lines that are not a formula', () => {
		const numbered = '1.\nA device.\n2.\nThe device of claim 1.';
		expect(inlineMathRuns(numbered)).toBe(numbered);
		const short = 'wherein R is\nmethyl\nethyl\nor\npropyl';
		// "or" is the only line of one or two characters, and the run has four token lines: it is joined.
		expect(inlineMathRuns(short)).toBe('wherein R is methyl ethyl or propyl');
		const two = 'wherein R is\nmethyl\nor\nand the rest of the claim text.';
		expect(inlineMathRuns(two)).toBe(two);
		const words = 'the group of\nmethyl\nethyl\npropyl\nand the rest of the claim text.';
		expect(inlineMathRuns(words)).toBe(words);
	});

	it('does not change text without line breaks', () => {
		expect(inlineMathRuns('x = 1')).toBe('x = 1');
	});
});

describe('inlineMath', () => {
	it('handles markup and token lines in one text', () => {
		const text = 'wherein <math><mi>a</mi><mo>=</mo><mn>1</mn></math> and\nb\n=\n2\nare constants.';
		expect(inlineMath(text)).toBe('wherein a = 1 and b = 2\nare constants.');
	});
});

describe('OPS claims with a MathML formula', () => {
	const xml =
		'<?xml version="1.0" encoding="UTF-8"?>' +
		'<ops:world-patent-data xmlns:ops="http://ops.epo.org"><ftxt:fulltext-documents xmlns="http://www.epo.org/fulltext" xmlns:ftxt="http://www.epo.org/fulltext">' +
		'<ftxt:fulltext-document system="ops.epo.org" fulltext-format="original"><claims lang="EN">' +
		'<claim num="0001"><claim-text>A method wherein the gain is\n<maths id="math0001" num="(1)">\n<math display="block">\n <mrow>\n  <mi>g</mi>\n  <mo>=</mo>\n' +
		'  <msub>\n   <mi>k</mi>\n   <mn>1</mn>\n  </msub>\n  <mo>+</mo>\n  <mi>x</mi>\n </mrow>\n</math>\n<img id="ib0001" file="imgb0001.tif"/>\n</maths>\nand g is positive.</claim-text></claim>' +
		'<claim num="0002"><claim-text>The method of claim 1 with <maths id="math0002" num=""><img id="ib0002" file="imgb0002.tif"/></maths> as shown.</claim-text></claim>' +
		'</claims></ftxt:fulltext-document></ftxt:fulltext-documents></ops:world-patent-data>';

	it('reads the formula as one inline string, not one token per line', async () => {
		const { claims } = extractNumberedClaims(await xmlToJson(xml, { preserveClaimOrder: true }));
		expect(claims).toEqual([
			{ number: '1', text: 'A method wherein the gain is\ng = k 1 + x\nand g is positive.' },
			{ number: '2', text: 'The method of claim 1 with  as shown.' },
		]);
	});
});
