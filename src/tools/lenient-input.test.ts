/*---------------------------------------------------------------------------------------------
 *  Number and boolean inputs that also accept their string form
 *  (./lenient-input.ts): a client with an old tool list sends an input that its
 *  list does not declare as a string. The value must parse, a string that is
 *  not a number must still fail, and the published JSON Schema must not change.
 *--------------------------------------------------------------------------------------------*/

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { toolInputJsonSchema, type ToolDefinition } from './definition.js';
import { booleanFromText, lenientBoolean, lenientNumber, numberFromText } from './lenient-input.js';
import { officeTools } from './office-tools.js';

const toolNamed = (name: string): ToolDefinition => {
	const found = officeTools().find((t) => t.name === name);
	if (!found) throw new Error(`no office tool named ${name}`);
	return found;
};

/** The JSON Schema of one input of a tool, as every host publishes it. */
function property(tool: string, input: string): Record<string, unknown> {
	const schema = toolInputJsonSchema(toolNamed(tool)) as { properties?: Record<string, Record<string, unknown>> };
	const found = schema.properties?.[input];
	if (!found) throw new Error(`${tool} has no input ${input}`);
	return found;
}

describe('numberFromText and booleanFromText', () => {
	it('convert only a value that is written as text', () => {
		expect(numberFromText('100')).toBe(100);
		expect(numberFromText(' 25 ')).toBe(25);
		expect(numberFromText('-3')).toBe(-3);
		expect(numberFromText('1.5')).toBe(1.5);
		expect(numberFromText(7)).toBe(7);
		for (const text of ['abc', '', ' ', '1e3', '0x10', '12abc', 'NaN', 'Infinity']) {
			expect(numberFromText(text)).toBe(text);
		}
		expect(numberFromText(null)).toBeNull();
		expect(numberFromText(true)).toBe(true);

		expect(booleanFromText('true')).toBe(true);
		expect(booleanFromText('False')).toBe(false);
		expect(booleanFromText('yes')).toBe('yes');
		expect(booleanFromText('1')).toBe('1');
		expect(booleanFromText(1)).toBe(1);
	});
});

describe('lenientNumber and lenientBoolean', () => {
	const plain = z.object({
		limit: z.number().int().min(1).max(1000).default(25).describe('Rows per answer.'),
		offset: z.number().int().min(0).optional().describe('Rows to skip.'),
		depth: z.number().describe('Hops.'),
		flag: z.boolean().default(false).describe('A flag.'),
		maybe: z.boolean().optional(),
		pages: z.array(z.number().int().min(1)).optional(),
	});
	const lenient = z.object({
		limit: lenientNumber(z.number().int().min(1).max(1000).default(25).describe('Rows per answer.')),
		offset: lenientNumber(z.number().int().min(0).optional().describe('Rows to skip.')),
		depth: lenientNumber(z.number().describe('Hops.')),
		flag: lenientBoolean(z.boolean().default(false).describe('A flag.')),
		maybe: lenientBoolean(z.boolean().optional()),
		pages: z.array(lenientNumber(z.number().int().min(1))).optional(),
	});

	it('the JSON Schema is the schema of the plain input, byte for byte', () => {
		expect(JSON.stringify(z.toJSONSchema(lenient))).toBe(JSON.stringify(z.toJSONSchema(plain)));
	});

	it('a string of digits parses to the number; the limits and the default stay', () => {
		expect(lenient.parse({ limit: '100', offset: '0', depth: '2', flag: 'true', maybe: 'false', pages: ['1', 2] })).toEqual({
			limit: 100,
			offset: 0,
			depth: 2,
			flag: true,
			maybe: false,
			pages: [1, 2],
		});
		expect(lenient.parse({ depth: 1 })).toEqual({ limit: 25, depth: 1, flag: false });
		expect(lenient.safeParse({ depth: 1, limit: '0' }).success).toBe(false);
		expect(lenient.safeParse({ depth: 1, limit: '1001' }).success).toBe(false);
		expect(lenient.safeParse({ depth: 1, limit: '1.5' }).success).toBe(false);
		expect(lenient.safeParse({ depth: 1, offset: '-1' }).success).toBe(false);
	});

	it('a string that is not the value fails with the same issue as before', () => {
		const number = lenient.safeParse({ depth: 1, limit: 'abc' });
		expect(number.success).toBe(false);
		expect(number.error?.issues[0]).toMatchObject({ code: 'invalid_type', expected: 'number', path: ['limit'] });
		const boolean = lenient.safeParse({ depth: 1, flag: 'yes' });
		expect(boolean.error?.issues[0]).toMatchObject({ code: 'invalid_type', expected: 'boolean', path: ['flag'] });
		expect(lenient.safeParse({ depth: 1, limit: '' }).success).toBe(false);
		expect(lenient.safeParse({ depth: 1, limit: true }).success).toBe(false);
	});
});

describe('the office tools accept a number input as a string (a client with an old tool list)', () => {
	const cases: Array<{ tool: string; base: Record<string, unknown>; inputs: string[] }> = [
		{ tool: 'get_bibliography', base: { patent_number: 'EP2549918B1' }, inputs: ['cited_limit', 'cited_offset'] },
		{ tool: 'get_legal_status', base: { patent_number: 'EP2549918B1' }, inputs: ['limit', 'offset'] },
		{ tool: 'get_family', base: { patent_number: 'EP2549918B1' }, inputs: ['limit', 'offset'] },
		{ tool: 'get_application_documents', base: { application_number: '13842859' }, inputs: ['limit', 'offset'] },
		{ tool: 'examiner_baseline', base: { publication: 'EP2110298B1' }, inputs: ['limit', 'members_limit', 'gaps_limit'] },
		{ tool: 'search_office_action_citations', base: { application_number: '13842859' }, inputs: ['size', 'offset'] },
		{ tool: 'search_npl', base: { query: 'crispr' }, inputs: ['limit', 'page'] },
	];

	for (const { tool, base, inputs } of cases) {
		for (const input of inputs) {
			it(`${tool} ${input}: "100" is 100, "abc" fails, and the schema is an integer`, () => {
				const schema = toolNamed(tool).input;
				// 100 is in the range of each of these inputs apart from search_npl limit (max 50).
				const text = tool === 'search_npl' && input === 'limit' ? '50' : '100';
				expect(schema.parse({ ...base, [input]: text })).toMatchObject({ [input]: Number(text) });
				expect(schema.parse({ ...base, [input]: Number(text) })).toMatchObject({ [input]: Number(text) });
				const bad = schema.safeParse({ ...base, [input]: 'abc' });
				expect(bad.success).toBe(false);
				expect(bad.error?.issues[0]).toMatchObject({ code: 'invalid_type', path: [input] });
				expect(property(tool, input).type).toBe('integer');
			});
		}
	}

	it('the published schema of an input keeps its type, limits, default and description', () => {
		expect(property('get_bibliography', 'cited_limit')).toEqual({
			type: 'integer',
			minimum: 1,
			maximum: 1000,
			default: 25,
			description: expect.stringContaining('The number of cited references in the answer'),
		});
		expect(property('get_bibliography', 'cited_offset')).toEqual({
			type: 'integer',
			minimum: 0,
			maximum: Number.MAX_SAFE_INTEGER,
			default: 0,
			description: 'The first cited reference of the page (0 = the first).',
		});
		expect(property('get_bibliography', 'include_designated_states')).toMatchObject({ type: 'boolean', default: false });
		expect(property('get_legal_status', 'limit')).toMatchObject({ type: 'integer', minimum: 1, maximum: 1000, default: 50 });
		expect(property('get_family', 'limit')).toMatchObject({ type: 'integer', minimum: 1, maximum: 1000, default: 100 });
	});

	it('a boolean input accepts "true" and "false"', () => {
		const schema = toolNamed('get_bibliography').input;
		expect(schema.parse({ patent_number: 'EP1000000B1', include_designated_states: 'true', resolve_npl: 'false' })).toMatchObject({
			include_designated_states: true,
			resolve_npl: false,
		});
		expect(schema.safeParse({ patent_number: 'EP1000000B1', include_designated_states: 'yes' }).success).toBe(false);
	});

	it('no number or boolean input of an office tool refuses its string form', () => {
		// Every top-level integer, number and boolean input of every office tool: the schema says the type, and the text form parses.
		for (const definition of officeTools()) {
			const schema = toolInputJsonSchema(definition) as { properties?: Record<string, Record<string, unknown>> };
			for (const [name, prop] of Object.entries(schema.properties ?? {})) {
				if (prop.type !== 'integer' && prop.type !== 'number' && prop.type !== 'boolean') continue;
				const text = prop.type === 'boolean' ? 'true' : String(prop.default ?? prop.minimum ?? 1);
				const result = definition.input.safeParse({ [name]: text });
				const refused = result.success ? [] : result.error.issues.filter((issue) => issue.path[0] === name);
				expect(refused, `${definition.name}.${name}`).toEqual([]);
			}
		}
	});
});
