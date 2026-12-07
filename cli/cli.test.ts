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
