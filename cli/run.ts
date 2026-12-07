/**
 * The test CLI of @flowleap/connectors: run the office clients and tools of
 * this package by hand, with the keys of the environment or, for DPMA, with
 * recorded answers (`--mock`). It is a tool of this repository and does not
 * ship in the package.
 */
import { createWriteStream } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { z } from 'zod';
import {
	createConnectors,
	DPMA_EXTRACT_PERIODS,
	DPMA_WEEKLY_PRODUCTS,
	dpmaTools,
	officeTools,
	ToolError,
	parseDpmaPatentQuery,
	validateDpmaPatentQuery,
	type ConnectorProvider,
	type DpmaExtractPeriod,
	type DpmaResult,
	type DpmaWeeklyProduct,
} from '../src/index.js';
import { dpmaMockFetch, MOCK_CONTENT } from './dpma-mock.js';
import { createCliHost, hasKeys, KEY_VARIABLES, type Env, type Fetch } from './host.js';

export interface CliIo {
	readonly env: Env;
	readonly stdout: (text: string) => void;
	readonly stderr: (text: string) => void;
	readonly fetch: Fetch;
}

const USAGE = `Usage: npm run cli -- <command> [options]

Commands:
  keys                              Which keys the environment holds (never their values)
  tools list                        Each tool, its set (office or dpma) and the key it needs
  tools schema <tool>               The JSON schema of the input of a tool
  tools run <tool> '<json input>'   Run a tool and print its answer as JSON.
                                    --mock works for the dpma tools only
  dpma version                      The version of the DPMA patent service
  dpma search '<expert query>'      An expert search, for example 'TI=Elektrofahrzeug'.
                                    The query is checked first; --no-validate sends it as it is.
  dpma validate '<expert query>'    Check an expert query, with no call
  dpma record <leading number>      The register record of one file, for example 100273602
  dpma lookup <number>              The register record of a file number or a publication
                                    number, for example EP4780303A1 or 'WO 2020/001234 A1'
  dpma extract <YYYY-MM-DD> <${DPMA_EXTRACT_PERIODS.join('|')}> [--out <file.zip>]
                                    A register extract (a ZIP of all changes of the period)
  dpma pdf <document id> [--out <file.pdf>]
                                    One publication as a PDF, for example DE102023000001A1
  dpma fulltext <document id> [--out <file.pdf>]
                                    One publication as a PDF with a text layer
  dpma weekly <product> <year> <week> --out <file.zip>
                                    A weekly package, streamed to the file. Products:
                                    ${Object.keys(DPMA_WEEKLY_PRODUCTS).join(', ')}

Options:
  --mock      Answer DPMA calls from the recorded answers in src/dpma/__fixtures__ (no contract needed).
              Recorded: search ${MOCK_CONTENT.searches.join(', ')}; record ${MOCK_CONTENT.records.join(', ')}.
              Every other call gets the recorded "no data" answer.
  --no-validate  Send a search query without the check of 'dpma validate'.
  --verbose   Show the info lines of the clients.

Keys (environment): ${Object.values(KEY_VARIABLES).flat().join(', ')}
`;

/** A wrong command line: exit 2. */
class UsageError extends Error {}

interface Parsed {
	readonly words: string[];
	readonly mock: boolean;
	readonly verbose: boolean;
	readonly validate: boolean;
	readonly out?: string;
}

function parse(args: readonly string[]): Parsed {
	const words: string[] = [];
	let mock = false;
	let verbose = false;
	let validate = true;
	let out: string | undefined;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === '--mock') mock = true;
		else if (arg === '--verbose') verbose = true;
		else if (arg === '--no-validate') validate = false;
		else if (arg === '--out') {
			out = args[++i];
			if (!out) throw new UsageError('--out needs a file name.');
		} else if (arg === '--help' || arg === '-h') words.unshift('help');
		else if (arg.startsWith('--')) throw new UsageError(`Unknown option ${arg}.`);
		else words.push(arg);
	}
	return { words, mock, verbose, validate, out };
}

function json(value: unknown): string {
	return `${JSON.stringify(value, (_key, item) => (item instanceof Uint8Array ? `<${item.byteLength} bytes>` : item), 2)}\n`;
}

export async function runCli(args: readonly string[], io: CliIo): Promise<number> {
	try {
		return await run(parse(args), io);
	} catch (error) {
		if (error instanceof UsageError) {
			io.stderr(`${error.message}\n\n${USAGE}`);
			return 2;
		}
		io.stderr(`error: ${error instanceof Error ? error.message : String(error)}\n`);
		return 1;
	}
}

async function run(parsed: Parsed, io: CliIo): Promise<number> {
	const [command, sub, ...rest] = parsed.words;
	if (command === undefined) throw new UsageError('No command.');
	if (command === 'help') {
		io.stdout(USAGE);
		return 0;
	}
	if (command === 'keys') return keys(io);
	const host = createCliHost({
		env: io.env,
		fetch: parsed.mock ? dpmaMockFetch : io.fetch,
		log: io.stderr,
		verbose: parsed.verbose,
		mockCredentials: parsed.mock ? { dpma: { username: 'mock', password: 'mock' } } : undefined,
	});
	const connectors = createConnectors(host);
	if (command === 'tools') {
		return tools(sub, rest, parsed, io, connectors);
	}
	if (command === 'dpma') return dpma(sub, rest, parsed, io, connectors);
	throw new UsageError(`Unknown command "${command}".`);
}

function keys(io: CliIo): number {
	for (const provider of Object.keys(KEY_VARIABLES) as ConnectorProvider[]) {
		const state = hasKeys(io.env, provider) ? 'set' : 'not set';
		io.stdout(`${provider.padEnd(16)} ${state.padEnd(8)} ${KEY_VARIABLES[provider].join(', ')}\n`);
	}
	return 0;
}

/** The two sets of tools: `officeTools()` (the backend and the agent service) and `dpmaTools()` (the door of the firm app). */
function toolSets() {
	return [
		...officeTools().map((definition) => ({ set: 'office', definition })),
		...dpmaTools().map((definition) => ({ set: 'dpma', definition })),
	];
}

async function tools(sub: string | undefined, rest: string[], parsed: Parsed, io: CliIo, connectors: ReturnType<typeof createConnectors>): Promise<number> {
	const sets = toolSets();
	if (sub === 'list') {
		for (const { set, definition } of sets) io.stdout(`${set.padEnd(7)} ${definition.name.padEnd(42)} ${definition.access ?? 'none'}\n`);
		return 0;
	}
	if (sub !== 'schema' && sub !== 'run') throw new UsageError(`Unknown tools command "${sub ?? ''}".`);
	const [name, input] = rest;
	const found = sets.find(({ definition }) => definition.name === name);
	if (!found) throw new UsageError(`No tool "${name ?? ''}". "tools list" shows the tools.`);
	const tool = found.definition;
	if (parsed.mock && sub === 'run' && found.set !== 'dpma') throw new UsageError('--mock covers only the dpma commands and tools: no other office has recorded answers.');
	if (sub === 'schema') {
		io.stdout(json(z.toJSONSchema(tool.input as z.ZodType)));
		return 0;
	}
	let raw: unknown;
	try {
		raw = JSON.parse(input ?? '{}');
	} catch {
		throw new UsageError(`The input of ${name} is not JSON: ${input}`);
	}
	const checked = tool.input.safeParse(raw);
	if (!checked.success) throw new UsageError(`${name} refuses the input: ${z.prettifyError(checked.error)}`);
	try {
		const answer = await tool.handler(checked.data, { connectors });
		io.stdout(typeof answer === 'string' ? `${answer}\n` : json(answer));
		return 0;
	} catch (error) {
		if (!(error instanceof ToolError)) throw error;
		io.stderr(`${error.code} (${error.status}): ${error.message}${error.details === undefined ? '' : ` ${JSON.stringify(error.details)}`}\n`);
		return 1;
	}
}

function report<T>(result: DpmaResult<T>, io: CliIo, print: (data: T) => void): number {
	if (result.ok) {
		print(result.data);
		return 0;
	}
	const { kind, message } = result.error;
	const hint = kind === 'not_configured' ? ` Set ${KEY_VARIABLES.dpma.join(' and ')}, or use --mock.` : '';
	io.stderr(`${kind}: ${message}${hint}\n`);
	return 1;
}

/** Print the size of a downloaded file, and write it to --out when given. */
async function saved(result: DpmaResult<Uint8Array>, parsed: Parsed, io: CliIo, suffix: string): Promise<number> {
	if (result.ok && parsed.out) await writeFile(parsed.out, result.data);
	return report(result, io, (bytes) => io.stdout(parsed.out ? `${bytes.byteLength} bytes written to ${parsed.out}\n` : `${bytes.byteLength} bytes (use --out <file.${suffix}> to keep them)\n`));
}

/** A whole number from the command line, else a usage error. */
function wholeNumber(value: string, name: string): number {
	if (!/^\d+$/.test(value)) throw new UsageError(`The ${name} "${value}" is not a whole number.`);
	return Number(value);
}

async function dpma(sub: string | undefined, rest: string[], parsed: Parsed, io: CliIo, connectors: ReturnType<typeof createConnectors>): Promise<number> {
	const { dpma: client } = connectors;
	const needs = (count: number, shape: string) => {
		if (rest.length !== count) throw new UsageError(`dpma ${sub} needs ${shape}.`);
	};
	switch (sub) {
		case 'version':
			needs(0, 'no argument');
			return report(await client.getVersion(), io, (version) => io.stdout(`${version}\n`));
		case 'search':
			needs(1, "one expert query, for example 'TI=Elektrofahrzeug'");
			if (parsed.validate) {
				const checked = validateDpmaPatentQuery(rest[0]!);
				if (!checked.ok) {
					io.stderr(`${checked.error.message}\nNo call was sent. Use --no-validate to send the query as it is.\n`);
					return 2;
				}
			}
			return report(await client.searchRegister(rest[0]!), io, (list) => io.stdout(json(list)));
		case 'validate': {
			needs(1, "one expert query, for example 'TI=Elektrofahrzeug'");
			const parsedQuery = parseDpmaPatentQuery(rest[0]!);
			const fields = parsedQuery.ok ? parsedQuery.data.fields.join(', ') : '';
			return report(validateDpmaPatentQuery(rest[0]!), io, () => io.stdout(`valid. Fields: ${fields}\n`));
		}
		case 'lookup':
			needs(1, 'one file number or publication number');
			return report(await client.lookupRegisterRecord(rest[0]!), io, (record) => io.stdout(json(record)));
		case 'pdf':
			needs(1, 'one document id, for example DE102023000001A1');
			return saved(await client.getPublicationPdf(rest[0]!), parsed, io, 'pdf');
		case 'fulltext':
			needs(1, 'one document id, for example DE102023000001A1');
			return saved(await client.getSearchableFullText(rest[0]!), parsed, io, 'pdf');
		case 'weekly': {
			needs(3, 'a product, a year and an ISO week');
			if (!parsed.out) throw new UsageError('dpma weekly needs --out <file.zip>: a weekly package can be some gigabytes.');
			const out = parsed.out;
			const result = await client.streamWeeklyDownload(rest[0] as DpmaWeeklyProduct, wholeNumber(rest[1]!, 'year'), wholeNumber(rest[2]!, 'week'));
			if (!result.ok) return report(result, io, () => undefined);
			let bytes = 0;
			const counted = Readable.fromWeb(result.data.stream as WebReadableStream<Uint8Array>).on('data', (chunk: Buffer) => (bytes += chunk.length));
			try {
				await pipeline(counted, createWriteStream(out));
			} catch (error) {
				await rm(out, { force: true });
				throw error;
			}
			io.stdout(`${bytes} bytes written to ${out}\n`);
			return 0;
		}
		case 'record':
			needs(1, 'one leading file number');
			return report(await client.getRegisterInfo(rest[0]!), io, (record) => io.stdout(json(record)));
		case 'extract':
			needs(2, 'a date and a period');
			return saved(await client.getRegisterExtract(rest[0]!, rest[1] as DpmaExtractPeriod), parsed, io, 'zip');
		default:
			throw new UsageError(`Unknown dpma command "${sub ?? ''}".`);
	}
}
