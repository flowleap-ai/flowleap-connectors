import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@hyzyla/pdfium', () => {
	throw new Error('@flowleap/connectors/dpma must not load @hyzyla/pdfium');
});
vi.mock('jpeg-js', () => {
	throw new Error('@flowleap/connectors/dpma must not load jpeg-js');
});
vi.mock('pngjs', () => {
	throw new Error('@flowleap/connectors/dpma must not load pngjs');
});
vi.mock('../ocr/index.js', () => {
	throw new Error('@flowleap/connectors/dpma must not load src/ocr');
});
vi.mock('../ops/rasterize.js', () => {
	throw new Error('@flowleap/connectors/dpma must not load src/ops/rasterize');
});

import {
	createDpmaConnectors,
	DPMA_BASE_URL,
	dpmaTools,
	ErrorCodes,
	parseDpmaRegisterRecord,
	ToolError,
	toolInputJsonSchema,
	validateDpmaPatentQuery,
	type ConnectorHost,
	type DpmaToolDefinition,
} from './index.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

function mockHost(
	fetchImpl: ConnectorHost['fetch'],
	credentials: ConnectorHost['credentials'] = async (provider) =>
		provider === 'dpma'
			? { status: 'available', credentials: { username: 'u', password: 'p' }, owner: 'host' }
			: { status: 'missing' },
): ConnectorHost {
	return {
		fetch: fetchImpl,
		credentials,
		logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
		now: () => 1_700_000_000_000,
	};
}

function runtimeImportSpecifiers(source: string): string[] {
	const specifiers: string[] = [];
	const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '');
	const pattern = /\b(?:import|export)\s+(?!type\b)(?:[\s\S]*?\bfrom\s+)?['"]([^'"]+)['"]/g;
	for (const match of stripped.matchAll(pattern)) {
		if (match[1]) specifiers.push(match[1]);
	}
	return specifiers;
}

describe('./dpma subpath entry', () => {
	it('exports DPMA_BASE_URL, dpmaTools, parseDpmaRegisterRecord, and validateDpmaPatentQuery', async () => {
		expect(DPMA_BASE_URL).toBe('https://dpmaconnect.dpma.de/dpmaws/rest-services');
		expect(dpmaTools().map((t) => t.name)).toEqual([
			'search_dpma_register',
			'get_dpma_register_record',
			'get_dpma_search_syntax',
		]);
		for (const def of dpmaTools()) {
			expect(toolInputJsonSchema(def)).toMatchObject({ type: 'object' });
		}

		const parsed = await parseDpmaRegisterRecord(fixture('patent_info_ep_application.xml'));
		expect(parsed.ok).toBe(true);
		if (parsed.ok) {
			expect(parsed.data.applicationNumber).toBe('24783466.6');
		}

		expect(validateDpmaPatentQuery('TI=Elektrofahrzeug UND INH=Siemens')).toEqual({
			ok: true,
			data: 'TI=Elektrofahrzeug UND INH=Siemens',
		});
		expect(validateDpmaPatentQuery('NOPE=foo')).toMatchObject({
			ok: false,
			error: { kind: 'bad_input' },
		});
	});

	it('runs the DPMA client and tools against a mock ConnectorHost without loading pdfium or ocr', async () => {
		const fetch = vi.fn(async (input: string | URL) => {
			const url = String(input);
			if (url.includes('/search/')) return new Response(fixture('patent_search.xml'));
			if (url.includes('/getRegisterInfo/')) return new Response(fixture('patent_info_ep_application.xml'));
			return new Response('1.0.0');
		});
		const connectors = createDpmaConnectors(mockHost(fetch));

		const version = await connectors.dpma.getVersion();
		expect(version).toEqual({ ok: true, data: '1.0.0' });

		const byName = new Map<string, DpmaToolDefinition>(dpmaTools().map((t) => [t.name, t]));
		const searchTool = byName.get('search_dpma_register')!;
		const searchAnswer = (await searchTool.handler(
			searchTool.input.parse({ query: 'TI=Elektrofahrzeug' }),
			{ connectors },
		)) as Record<string, unknown>;
		expect(searchAnswer).toMatchObject({ query: 'TI=Elektrofahrzeug', hitsTotal: 4, hitsReturned: 4 });

		const recordTool = byName.get('get_dpma_register_record')!;
		const recordAnswer = (await recordTool.handler(
			recordTool.input.parse({ number: 'E247834666' }),
			{ connectors },
		)) as Record<string, unknown>;
		expect(recordAnswer).toMatchObject({ applicationNumber: '24783466.6', eventsTotal: 3 });

		const syntaxTool = byName.get('get_dpma_search_syntax')!;
		const syntaxAnswer = (await syntaxTool.handler(syntaxTool.input.parse({}), { connectors })) as Record<string, unknown>;
		expect(syntaxAnswer).toMatchObject({ provider: 'dpma' });

		const missingHost = createDpmaConnectors(mockHost(fetch, async () => ({ status: 'missing' })));
		const err = await recordTool.handler(recordTool.input.parse({ number: 'E247834666' }), { connectors: missingHost }).then(
			() => undefined,
			(thrown: unknown) => thrown,
		);
		expect(err).toBeInstanceOf(ToolError);
		expect(err).toMatchObject({ status: 400, code: ErrorCodes.data_keys_required });
	});

	it('has zero transitive runtime imports of @hyzyla/pdfium, jpeg-js, pngjs, src/ocr, or src/ops/rasterize', () => {
		const entryFile = fileURLToPath(new URL('./index.ts', import.meta.url));
		const visited = new Set<string>();
		const external = new Set<string>();
		const queue = [entryFile];

		while (queue.length > 0) {
			const file = queue.pop()!;
			if (visited.has(file)) continue;
			visited.add(file);
			const source = readFileSync(file, 'utf8');
			for (const specifier of runtimeImportSpecifiers(source)) {
				if (specifier.startsWith('.')) {
					const target = resolve(dirname(file), specifier.replace(/\.js$/, '.ts'));
					queue.push(target);
				} else {
					external.add(specifier);
				}
			}
		}

		expect(external.has('@hyzyla/pdfium')).toBe(false);
		expect(external.has('jpeg-js')).toBe(false);
		expect(external.has('pngjs')).toBe(false);
		for (const file of visited) {
			expect(file).not.toMatch(/\/src\/ocr\//);
			expect(file).not.toMatch(/\/src\/ops\/rasterize\.ts$/);
		}
	});
});
