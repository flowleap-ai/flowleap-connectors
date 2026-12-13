import { describe, expect, it } from 'vitest';
import { createFakeHost } from '../__tests__/fake-host.js';
import {
	connectorHelp,
	createConnectors,
	DPMA_CONNECTOR_HELP,
	dpmaTools,
	OFFICE_HELP_PROVIDERS,
	officeTools,
	SEARCH_PATENTS_INDEX_DESCRIPTION,
	type ConnectorHelpEntry,
	type ToolContext,
} from '../index.js';

function noNetworkContext(): ToolContext {
	return {
		connectors: createConnectors(
			createFakeHost({
				fetch: async () => {
					throw new Error('help tools must not make network calls');
				},
			}),
		),
	};
}

describe('connector help (F12 08, ADR 0039 decision 5)', () => {
	const officeByName = new Map(officeTools().map((definition) => [definition.name, definition]));
	const dpmaByName = new Map(dpmaTools().map((definition) => [definition.name, definition]));

	it('serves syntax, rules, limits and examples for every office connector with no network call', async () => {
		const syntaxTool = officeByName.get('get_search_syntax')!;
		const ctx = noNetworkContext();

		for (const provider of OFFICE_HELP_PROVIDERS) {
			const input = syntaxTool.input.parse({ provider });
			const answer = (await syntaxTool.handler(input, ctx)) as ConnectorHelpEntry;
			expect(answer, provider).toEqual(connectorHelp(provider));
			expect(answer.provider).toBe(provider);
			expect(answer.summary.trim().length, `${provider} summary`).toBeGreaterThan(20);
			expect(Object.keys(answer.fields).length, `${provider} fields`).toBeGreaterThan(0);
			expect(answer.rules.length, `${provider} rules`).toBeGreaterThan(0);
			expect(answer.limits.length, `${provider} limits`).toBeGreaterThan(0);
			expect(answer.examples.length, `${provider} examples`).toBeGreaterThan(0);
		}
	});

	it('carries the provider rules and limits moved out of skills', () => {
		const ops = connectorHelp('epo_ops');
		expect(ops.fields.cl).toContain('IPC or CPC');
		expect(ops.rules.join(' ')).toContain('at least 3 characters');
		expect(ops.rules.join(' ')).toContain('Repeat the field name inside parentheses');
		expect(ops.limits.join(' ')).toContain('10 terms');
		expect(ops.limits.join(' ')).toContain('newest first');
		expect(ops.limits.join(' ')).toContain('100 results per page');

		const uspto = connectorHelp('uspto');
		expect(uspto.rules.join(' ')).toContain('only free-text field');
		expect(uspto.rules.join(' ')).toContain('US 20150284881 A1');
		expect(uspto.limits.join(' ')).toContain('limit 1 to 100');

		const openalex = connectorHelp('openalex');
		expect(openalex.limits.join(' ')).toContain('50 results per page');
		expect(openalex.rules.join(' ')).toContain('status="matched"');

		const academic = connectorHelp('academic');
		expect(academic.limits.join(' ')).toContain('100 results per call');
		expect(academic.rules.join(' ')).toContain('rate_limited');

		const ocr = connectorHelp('ocr');
		expect(ocr.limits.join(' ')).toContain('PDF');
		expect(ocr.limits.join(' ')).toContain('24 hours');
	});

	it('serves DPMA syntax and limits via get_dpma_search_syntax with no network call', async () => {
		const dpmaHelp = dpmaByName.get('get_dpma_search_syntax')!;
		const answer = (await dpmaHelp.handler(dpmaHelp.input.parse({}), noNetworkContext())) as typeof DPMA_CONNECTOR_HELP;
		expect(answer.provider).toBe('dpma');
		expect(answer.fields.length).toBeGreaterThan(0);
		expect(answer.rules.length).toBeGreaterThan(0);
		expect(answer.limits.length).toBeGreaterThan(0);
		expect(answer.limits.join(' ')).toContain('10,000');
		expect(answer.limits.join(' ')).toContain('rate_limit_exceeded');
	});

	it('points literature, citation and OCR tools to their help provider', () => {
		expect(officeByName.get('search_npl')!.description).toContain('provider="openalex"');
		expect(officeByName.get('search_academic')!.description).toContain('provider="academic"');
		expect(officeByName.get('search_enriched_citations')!.description).toContain('US 20150284881 A1');
		expect(officeByName.get('ocr')!.description).toContain('provider="ocr"');
	});

	it('names the help call in each search tool, and the provider of each help', () => {
		// search_patents keeps its text of before ADR 0026 byte for byte (search-patents-schema.test.ts); it names get_search_syntax.
		expect(officeByName.get('search_patents')!.description).toContain('Use get_search_syntax');
		expect(officeByName.get('search_register')!.description).toContain('get_search_syntax(provider="epo_register")');
		expect(dpmaByName.get('search_dpma_register')!.description).toContain('get_dpma_search_syntax');
	});

	it('keeps each tool text free of method, backend history and tools that a host may not have', () => {
		for (const definition of [
			...officeTools(),
			...dpmaTools(),
			{ name: 'search_patents (with the index)', description: SEARCH_PATENTS_INDEX_DESCRIPTION },
		]) {
			const text = definition.description;
			expect(text, definition.name).not.toMatch(/\brecipe\b/i);
			expect(text, definition.name).not.toMatch(/\blegacy\b/i);
			expect(text, definition.name).not.toMatch(/#\d+|\bPRD\b/);
			for (const mention of text.match(/patstat_\w+/g) ?? []) {
				expect(text, `${definition.name} names ${mention} without a condition`).toContain(`${mention} is in your tool list`);
			}
		}
	});
});
