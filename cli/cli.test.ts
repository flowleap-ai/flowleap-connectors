import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from './run.js';

/** Run the CLI with captured output and a fetch that fails any network call. */
async function cli(args: string[], env: Record<string, string> = {}) {
	let stdout = '';
	let stderr = '';
	const code = await runCli(args, {
		env,
		stdout: (text) => (stdout += text),
		stderr: (text) => (stderr += text),
		fetch: async (input) => {
			throw new Error(`no network in tests: ${String(input)}`);
		},
	});
	return { code, stdout, stderr };
}

describe('the test CLI', () => {
	it('shows the usage and exits 2 with no command', async () => {
		const run = await cli([]);
		expect(run.code).toBe(2);
		expect(run.stderr).toContain('Usage');
	});

	it('refuses an unknown command with exit 2', async () => {
		const run = await cli(['nothing']);
		expect(run.code).toBe(2);
		expect(run.stderr).toContain('nothing');
	});

	describe('tools', () => {
		it('lists each office tool with the key it needs', async () => {
			const run = await cli(['tools', 'list']);
			expect(run.code).toBe(0);
			expect(run.stdout).toMatch(/search_patents\s+epoOps/);
			expect(run.stdout).toMatch(/search_npl\s+none/);
		});

		it('prints the input schema of one tool as JSON', async () => {
			const run = await cli(['tools', 'schema', 'get_bibliography']);
			expect(run.code).toBe(0);
			expect(JSON.parse(run.stdout).type).toBe('object');
		});

		it('refuses a tool that does not exist', async () => {
			const run = await cli(['tools', 'run', 'no_such_tool', '{}']);
			expect(run.code).toBe(2);
			expect(run.stderr).toContain('no_such_tool');
		});

		it('refuses input that is not JSON', async () => {
			const run = await cli(['tools', 'run', 'get_search_syntax', '{not json']);
			expect(run.code).toBe(2);
			expect(run.stderr).toContain('JSON');
		});

		it('refuses input that the schema of the tool refuses', async () => {
			const run = await cli(['tools', 'run', 'get_bibliography', '{}']);
			expect(run.code).toBe(2);
			expect(run.stderr).toContain('get_bibliography');
		});

		it('runs a tool that needs no key and no network', async () => {
			const run = await cli(['tools', 'run', 'get_search_syntax', '{}']);
			expect(run.code).toBe(0);
			expect(run.stdout.length).toBeGreaterThan(0);
		});

		it('lists both sets of tools, with the set name', async () => {
			const run = await cli(['tools', 'list']);
			expect(run.stdout).toMatch(/^office\s+search_patents\s+epoOps$/m);
			expect(run.stdout).toMatch(/^dpma\s+search_dpma_register\s+dpma$/m);
			expect(run.stdout).toMatch(/^dpma\s+get_dpma_search_syntax\s+none$/m);
		});

		it('prints the input schema of a DPMA tool', async () => {
			const run = await cli(['tools', 'schema', 'get_dpma_register_record']);
			expect(run.code).toBe(0);
			expect(JSON.parse(run.stdout).properties.number.type).toBe('string');
		});

		it('runs the DPMA tools with the recorded answers (--mock)', async () => {
			const search = await cli(['tools', 'run', 'search_dpma_register', '{"query":"TI=Elektrofahrzeug","limit":2}', '--mock']);
			expect(search.code, search.stderr).toBe(0);
			expect(JSON.parse(search.stdout)).toMatchObject({ hitsTotal: 4, hitsReturned: 2, nextOffset: 2 });
			const record = await cli(['tools', 'run', 'get_dpma_register_record', '{"number":"EP4780303A1"}', '--mock']);
			expect(record.code, record.stderr).toBe(0);
			expect(JSON.parse(record.stdout).applicationNumber).toBe('24783466.6');
			const syntax = await cli(['tools', 'run', 'get_dpma_search_syntax', '{}']);
			expect(JSON.parse(syntax.stdout).fields).toHaveLength(80);
		});

		it('reports the error of a tool with its code and exit 1', async () => {
			const invalid = await cli(['tools', 'run', 'search_dpma_register', '{"query":"INH=(Bosch"}', '--mock']);
			expect(invalid.code).toBe(1);
			expect(invalid.stderr).toContain('INVALID_INPUT (422)');
			expect(invalid.stderr).toContain('unclosed parentheses');
			const noAccess = await cli(['tools', 'run', 'get_dpma_register_record', '{"number":"E247834666"}']);
			expect(noAccess.code).toBe(1);
			expect(noAccess.stderr).toContain('data_keys_required (400)');
		});

		it('runs no tool in mock mode, because only DPMA has recorded answers', async () => {
			const run = await cli(['tools', 'run', 'get_search_syntax', '{}', '--mock']);
			expect(run.code).toBe(2);
			expect(run.stderr).toContain('--mock');
		});
	});

	describe('keys', () => {
		it('tells which keys the environment holds and never prints a value', async () => {
			const run = await cli(['keys'], { EPO_CLIENT_ID: 'id-123', EPO_CLIENT_SECRET: 'secret-456' });
			expect(run.code).toBe(0);
			expect(run.stdout).toMatch(/epoOps\s+set/);
			expect(run.stdout).toMatch(/dpma\s+not set/);
			expect(run.stdout).not.toContain('id-123');
			expect(run.stdout).not.toContain('secret-456');
		});
	});

	describe('dpma with recorded answers (--mock)', () => {
		it('reads the version', async () => {
			const run = await cli(['dpma', 'version', '--mock']);
			expect(run.code).toBe(0);
			expect(run.stdout.trim()).toBe('8.26.0-b12');
		});

		it('searches the register', async () => {
			const run = await cli(['dpma', 'search', 'TI=Elektrofahrzeug', '--mock']);
			expect(run.code).toBe(0);
			const list = JSON.parse(run.stdout);
			expect(list.hitCount).toBe(4);
			expect(list.hits[0].leadingRegisteredNumber).toBe('82337144');
		});

		it('answers a search with no recorded answer as an empty list', async () => {
			const run = await cli(['dpma', 'search', 'TI=Nothing', '--mock']);
			expect(run.code).toBe(0);
			expect(JSON.parse(run.stdout).hits).toEqual([]);
		});

		it('reads a register record', async () => {
			const run = await cli(['dpma', 'record', '100273602', '--mock']);
			expect(run.code).toBe(0);
			const record = JSON.parse(run.stdout);
			expect(record.applicationNumber).toBe('10027360.2');
			expect(record.applicants[0].name).toContain('DENSO');
		});

		it('reads the record of a European file', async () => {
			const run = await cli(['dpma', 'record', 'E247834666', '--mock']);
			expect(run.code).toBe(0);
			const record = JSON.parse(run.stdout);
			expect(record.applicationNumber).toBe('24783466.6');
			expect(record.regionalPublications).toContainEqual(expect.objectContaining({ country: 'EP', number: '4780303' }));
		});

		it('reads the record of a PCT file', async () => {
			const run = await cli(['dpma', 'record', 'CN2019089592', '--mock']);
			expect(run.code).toBe(0);
			const record = JSON.parse(run.stdout);
			expect(record.applicationNumber).toBe('PCT/CN2019/089592');
		});

		it('finds the EP file and the PCT file by publication number', async () => {
			const ep = await cli(['dpma', 'search', 'PN=EP4780303A1', '--mock']);
			expect(ep.code).toBe(0);
			expect(JSON.parse(ep.stdout).hits[0].leadingRegisteredNumber).toBe('E247834666');
			const pct = await cli(['dpma', 'search', 'PN=WO2020001234A1', '--mock']);
			expect(pct.code).toBe(0);
			expect(JSON.parse(pct.stdout).hits[0].numberClass).toEqual({ system: 'PCT', country: 'WO', receivingOffice: 'CN' });
		});

		it('reports a value that the DPMA refused as bad input', async () => {
			const run = await cli(['dpma', 'search', 'PN=E247834666', '--mock']);
			expect(run.code).toBe(1);
			expect(run.stderr).toContain('bad_input');
		});

		it('reports a file with no recorded answer as a failure with exit 1', async () => {
			const run = await cli(['dpma', 'record', '999999999', '--mock']);
			expect(run.code).toBe(1);
			expect(run.stderr).toContain('not_available');
		});

		it('refuses a query that is not valid before any call, with exit 2', async () => {
			const run = await cli(['dpma', 'search', 'INH=(Bosch', '--mock']);
			expect(run.code).toBe(2);
			expect(run.stderr).toContain('unclosed parentheses');
			expect(run.stderr).toContain('--no-validate');
			expect(run.stdout).toBe('');
		});

		it('sends a query that is not valid with --no-validate', async () => {
			const run = await cli(['dpma', 'search', 'INH=(Bosch', '--mock', '--no-validate']);
			expect(run.code).toBe(0);
			expect(JSON.parse(run.stdout).hits).toEqual([]);
		});

		it('validates a query with no call', async () => {
			const valid = await cli(['dpma', 'validate', 'TI=Motor UND INH="Siemens AG"']);
			expect(valid.code).toBe(0);
			expect(valid.stdout).toContain('TI, INH');
			const invalid = await cli(['dpma', 'validate', 'MARKE=test']);
			expect(invalid.code).toBe(1);
			expect(invalid.stderr).toContain('unknown field');
		});

		it('looks up a record by publication number or by file number', async () => {
			const ep = await cli(['dpma', 'lookup', 'EP4780303A1', '--mock']);
			expect(ep.code).toBe(0);
			expect(JSON.parse(ep.stdout).applicationNumber).toBe('24783466.6');
			const pct = await cli(['dpma', 'lookup', 'WO 2020/001234 A1', '--mock']);
			expect(pct.code).toBe(0);
			expect(JSON.parse(pct.stdout).applicationNumber).toBe('PCT/CN2019/089592');
			const file = await cli(['dpma', 'lookup', 'e247834666', '--mock']);
			expect(file.code).toBe(0);
			expect(JSON.parse(file.stdout).applicationNumber).toBe('24783466.6');
		});

		it('answers the calls with no recorded answer with the recorded "no data" answer', async () => {
			for (const args of [
				['pdf', 'DE102023000001A1'],
				['fulltext', 'DE102023000001A1'],
				['weekly', 'patentSpecificationsXml', '2026', '45'],
			]) {
				const run = await cli(['dpma', ...args, '--out', join(tmpdir(), 'flowleap-cli-never-written'), '--mock']);
				expect(run.code).toBe(1);
				expect(run.stderr).toContain('not_available');
			}
		});

		it('refuses a weekly download without --out, and a week that is not a number', async () => {
			expect((await cli(['dpma', 'weekly', 'patentSpecificationsXml', '2026', '45', '--mock'])).code).toBe(2);
			expect((await cli(['dpma', 'weekly', 'patentSpecificationsXml', '2026', 'x', '--out', 'f.zip', '--mock'])).code).toBe(2);
		});

		it('reports bad input before any call', async () => {
			const run = await cli(['dpma', 'extract', 'tomorrow', 'daily', '--mock']);
			expect(run.code).toBe(1);
			expect(run.stderr).toContain('bad_input');
		});
	});

	describe('dpma live', () => {
		it('names the variables to set when the environment holds no DPMA access', async () => {
			const run = await cli(['dpma', 'version']);
			expect(run.code).toBe(1);
			expect(run.stderr).toContain('DPMA_CONNECT_PLUS_USERNAME');
		});

		/** Run a DPMA command against a fake DPMA that answers `body`. */
		async function live(args: string[], body: Uint8Array) {
			let stdout = '';
			let stderr = '';
			const calls: string[] = [];
			const code = await runCli(args, {
				env: { DPMA_CONNECT_PLUS_USERNAME: 'u', DPMA_CONNECT_PLUS_PASSWORD: 'p' },
				stdout: (text) => (stdout += text),
				stderr: (text) => (stderr += text),
				fetch: async (input) => {
					calls.push(String(input));
					return new Response(new Uint8Array(body));
				},
			});
			return { code, stdout, stderr, calls };
		}

		it('writes a publication PDF, a searchable full text and a weekly download to --out', async () => {
			const dir = await mkdtemp(join(tmpdir(), 'flowleap-cli-'));
			try {
				const pdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n');
				const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
				const service = 'https://dpmaconnect.dpma.de/dpmaws/rest-services/DPMAregisterPatService';
				for (const [args, body, path] of [
					[['pdf', 'DE 10 2023 000 001 A1'], pdf, 'getPatentpublikation_PDF/DE102023000001A1'],
					[['fulltext', 'DE102023000001A1'], pdf, 'getRecherchierbarerVolltext/DE102023000001A1'],
					[['weekly', 'patentSpecificationsXml', '2026', '45'], zip, 'getPatentschriften_Volltext_XML/202645'],
				] as const) {
					const out = join(dir, args[0]);
					const run = await live(['dpma', ...args, '--out', out], body);
					expect(run.code, run.stderr).toBe(0);
					expect(run.calls).toEqual([`${service}/${path}`]);
					expect(run.stdout).toContain(`${body.byteLength} bytes written to ${out}`);
					expect(new Uint8Array(await readFile(out))).toEqual(body);
				}
			} finally {
				await rm(dir, { recursive: true, force: true });
			}
		});

		it('sends the call to the DPMA with the access of the environment', async () => {
			const calls: string[] = [];
			let stdout = '';
			const code = await runCli(['dpma', 'version'], {
				env: { DPMA_CONNECT_PLUS_USERNAME: 'u', DPMA_CONNECT_PLUS_PASSWORD: 'p' },
				stdout: (text) => (stdout += text),
				stderr: () => {},
				fetch: async (input, init) => {
					calls.push(`${String(input)} ${new Headers(init?.headers).get('authorization')}`);
					return new Response('9.0.0', { status: 200 });
				},
			});
			expect(code).toBe(0);
			expect(stdout.trim()).toBe('9.0.0');
			expect(calls).toEqual([`https://dpmaconnect.dpma.de/dpmaws/rest-services/DPMAregisterPatService/version Basic ${Buffer.from('u:p').toString('base64')}`]);
		});
	});
});
