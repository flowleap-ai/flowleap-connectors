/*---------------------------------------------------------------------------------------------
 *  search_patents publishes the publication index only for a host that serves it (ADR 0026).
 *
 *  The free desktop app (ADR 0025) and every other host without a publication
 *  index must publish the tool exactly as before ADR 0026: the fixture is the
 *  description and input JSON schema generated from main's search-parity.ts
 *  (before #618), byte for byte. A host that declares the capability
 *  (`officeTools({ publicationIndex: true })`) publishes provider `index` and
 *  its filters on the same tool and handler.
 *--------------------------------------------------------------------------------------------*/

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toolInputJsonSchema } from './definition.js';
import { officeTools } from './office-tools.js';

const PRE_ADR_0026 = JSON.parse(
	readFileSync(new URL('./__fixtures__/search-patents.pre-adr-0026.json', import.meta.url), 'utf8'),
) as { description: string; inputSchema: unknown };

function searchPatents(options?: { publicationIndex?: boolean }) {
	const definition = officeTools(options).find((d) => d.name === 'search_patents');
	if (!definition) throw new Error('search_patents is not an office tool');
	return definition;
}

describe('search_patents schema by host capability', () => {
	it('a host without a publication index publishes the pre-ADR-0026 description and schema, byte for byte', () => {
		const definition = searchPatents();
		expect(JSON.stringify(toolInputJsonSchema(definition))).toBe(JSON.stringify(PRE_ADR_0026.inputSchema));
		expect(definition.description).toBe(PRE_ADR_0026.description);
		expect(searchPatents({ publicationIndex: false })).toBe(definition);
	});

	it('a host with a publication index publishes provider index and its filters on the same tool', () => {
		const definition = searchPatents({ publicationIndex: true });
		const schema = toolInputJsonSchema(definition) as {
			properties: Record<string, { enum?: string[] }>;
		};
		expect(schema.properties.provider.enum).toEqual(['epo_ops', 'uspto', 'index']);
		for (const filter of ['cpc', 'applicant', 'inventor', 'office', 'kind', 'from', 'to']) {
			expect(schema.properties).toHaveProperty(filter);
		}
		expect(definition.handler).toBe(searchPatents().handler);
		expect(definition.description).toContain('provider=index');
	});

	it('the base schema refuses provider index', () => {
		expect(searchPatents().input.safeParse({ query: 'x', provider: 'index' }).success).toBe(false);
		expect(searchPatents({ publicationIndex: true }).input.safeParse({ query: 'x', provider: 'index' }).success).toBe(true);
	});
});
