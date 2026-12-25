import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { ConnectorCredentialMap, ConnectorProvider, InpiCredentials } from './index.js';

function runtimeImportSpecifiers(source: string): string[] {
	const specifiers: string[] = [];
	const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '');
	const pattern = /\b(?:import|export)\s+(?!type\b)(?:[\s\S]*?\bfrom\s+)?['"]([^'"]+)['"]/g;
	for (const match of stripped.matchAll(pattern)) {
		if (match[1]) specifiers.push(match[1]);
	}
	return specifiers;
}

describe('./inpi subpath entry', () => {
	it('names INPI as a provider whose credentials are a user name and a password', () => {
		expectTypeOf<'inpi'>().toMatchTypeOf<ConnectorProvider>();
		expectTypeOf<ConnectorCredentialMap['inpi']>().toEqualTypeOf<InpiCredentials>();
		expectTypeOf<InpiCredentials>().toEqualTypeOf<{ readonly username: string; readonly password: string }>();
	});

	it('is exported by the package as ./inpi', () => {
		const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')) as {
			exports: Record<string, { types: string; default: string }>;
		};
		expect(pkg.exports['./inpi']).toEqual({ types: './dist/inpi/index.d.ts', default: './dist/inpi/index.js' });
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
					queue.push(resolve(dirname(file), specifier.replace(/\.js$/, '.ts')));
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
