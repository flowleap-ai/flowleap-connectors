/**
 * The DPMA of the mock mode: a `fetch` that answers DPMAconnectPlus calls
 * from the recorded answers in `src/dpma/__fixtures__/`. A call with no
 * recorded answer gets the recorded "no data" answer of the DPMA. Any other
 * address is refused: only DPMA has recorded answers.
 */
import { readFile } from 'node:fs/promises';
import { DPMA_BASE_URL } from '../src/index.js';
import type { Fetch } from './host.js';

const FIXTURES = new URL('../src/dpma/__fixtures__/', import.meta.url);
const SERVICE = `${DPMA_BASE_URL}/DPMAregisterPatService/`;

/** The recorded searches, by query. Any other query answers the recorded empty list. */
const SEARCHES: Readonly<Record<string, string>> = {
	'TI=Elektrofahrzeug': 'patent_search.xml',
};

/** The recorded register records, by leading file number. */
const RECORDS: Readonly<Record<string, string>> = {
	'100273602': 'patent_info.xml',
};

/** What the mock mode can answer, for the usage text. */
export const MOCK_CONTENT = {
	searches: Object.keys(SEARCHES),
	records: Object.keys(RECORDS),
};

function fixtureFor(path: string): string {
	if (path === 'version') return 'version.txt';
	if (path.startsWith('search/')) return SEARCHES[decodeURIComponent(path.slice('search/'.length))] ?? 'patent_search_empty.xml';
	if (path.startsWith('getRegisterInfo/')) return RECORDS[path.slice('getRegisterInfo/'.length)] ?? 'data_not_available.xml';
	// No register extract is recorded.
	return 'data_not_available.xml';
}

export const dpmaMockFetch: Fetch = async (input) => {
	const url = String(input);
	if (!url.startsWith(SERVICE)) throw new Error(`The mock mode has no recorded answer for ${new URL(url).host}: only DPMA has recorded answers.`);
	const body = await readFile(new URL(fixtureFor(url.slice(SERVICE.length)), FIXTURES));
	return new Response(body, { status: 200 });
};
