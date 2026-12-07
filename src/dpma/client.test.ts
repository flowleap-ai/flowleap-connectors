import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { createFakeHost, hostCredentials, type FakeHost } from '../__tests__/fake-host.js';
import { createConnectors } from '../index.js';
import { ClientGoneError } from '../errors.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

const BASE = 'https://dpmaconnect.dpma.de/dpmaws/rest-services/DPMAregisterPatService';

function linked(answer: (url: string, init?: RequestInit) => Response | Promise<Response>): { host: FakeHost; fetch: ReturnType<typeof vi.fn> } {
	const fetch = vi.fn(async (input: string | URL, init?: RequestInit) => answer(String(input), init));
	const host = createFakeHost({ fetch, credentials: { dpma: hostCredentials<'dpma'>({ username: 'testuser', password: 'testuser' }) } });
	return { host, fetch };
}

describe('the DPMA client', () => {
	it('sends no request without a credential', async () => {
		const host = createFakeHost();
		const { dpma } = createConnectors(host);
		expect(await dpma.getVersion()).toMatchObject({ ok: false, error: { kind: 'not_configured' } });
		expect(await dpma.searchRegister('TI=Elektrofahrzeug')).toMatchObject({ ok: false, error: { kind: 'not_configured' } });
		expect(host.fetch).not.toHaveBeenCalled();
	});

	it('sends no request when the host refuses its credential to the caller', async () => {
		const host = createFakeHost({ credentials: { dpma: { status: 'required' } } });
		expect(await createConnectors(host).dpma.getVersion()).toMatchObject({ ok: false, error: { kind: 'keys_required' } });
		expect(host.fetch).not.toHaveBeenCalled();
	});

	it('reads the version with HTTP Basic authentication', async () => {
		const { host, fetch } = linked(() => new Response(fixture('version.txt')));
		expect(await createConnectors(host).dpma.getVersion()).toEqual({ ok: true, data: '8.26.0-b12' });
		expect(fetch).toHaveBeenCalledTimes(1);
		const [url, init] = fetch.mock.calls[0]!;
		expect(url).toBe(`${BASE}/version`);
		// The example of the interface description: testuser:testuser.
		expect((init as RequestInit).headers).toEqual({ Authorization: 'Basic dGVzdHVzZXI6dGVzdHVzZXI=' });
		// The DPMA is not an office with a trial budget: no upstream_call is reported.
		expect(host.events).toEqual([]);
	});

	it('reports a refused login, whatever the HTTP status', async () => {
		for (const status of [200, 401]) {
			const { host } = linked(() => new Response(fixture('auth_error.xml'), { status }));
			expect(await createConnectors(host).dpma.getVersion()).toEqual({ ok: false, error: { kind: 'auth', message: 'Authentification failed', status } });
		}
		const { host } = linked(() => new Response('', { status: 401 }));
		expect(await createConnectors(host).dpma.getVersion()).toMatchObject({ ok: false, error: { kind: 'auth', status: 401 } });
	});

	it('puts the expert query in one encoded path segment', async () => {
		const { host, fetch } = linked(() => new Response(fixture('patent_search.xml')));
		const result = await createConnectors(host).dpma.searchRegister(' INH=Müller & Söhne/GmbH UND AT>=01.01.2020 ');
		expect(result.ok && result.data.hits).toHaveLength(4);
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/search/${encodeURIComponent('INH=Müller & Söhne/GmbH UND AT>=01.01.2020')}`);
	});

	it('decodes an XML answer that declares ISO-8859-1 with that encoding', async () => {
		const xml = `<?xml version="1.0" encoding="ISO-8859-1"?><PatentHitList HitCount="1"><PatentHitListRecord><leading-registered-number>100273602</leading-registered-number><invention-title>Lüftungsgerät für Häuser</invention-title><applicants><applicant>Müller GmbH</applicant></applicants></PatentHitListRecord></PatentHitList>`;
		const { host } = linked(() => new Response(new Uint8Array(Buffer.from(xml, 'latin1'))));
		const result = await createConnectors(host).dpma.searchRegister('TI=Lüftung');
		expect(result).toMatchObject({ ok: true, data: { hits: [{ title: 'Lüftungsgerät für Häuser', applicants: ['Müller GmbH'] }] } });
	});

	it('still reads a UTF-8 answer as UTF-8', async () => {
		const xml = `<?xml version='1.0' encoding='utf-8'?><PatentHitList HitCount="1"><PatentHitListRecord><leading-registered-number>100273602</leading-registered-number><invention-title>Lüftungsgerät</invention-title></PatentHitListRecord></PatentHitList>`;
		const { host } = linked(() => new Response(xml));
		expect(await createConnectors(host).dpma.searchRegister('TI=Lüftung')).toMatchObject({ ok: true, data: { hits: [{ title: 'Lüftungsgerät' }] } });
	});

	it('refuses an empty query without a request', async () => {
		const { host, fetch } = linked(() => new Response(''));
		expect(await createConnectors(host).dpma.searchRegister('  ')).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(fetch).not.toHaveBeenCalled();
	});

	it('gives a cut list as data, marked limited', async () => {
		const { host } = linked(() => new Response(fixture('patent_search_limited.xml')));
		const result = await createConnectors(host).dpma.searchRegister('ST=erloschen');
		expect(result).toMatchObject({ ok: true, data: { limited: true } });
	});

	it('gives the query failure of the DPMA', async () => {
		const { host } = linked(() => new Response(fixture('patent_search_error.xml')));
		expect(await createConnectors(host).dpma.searchRegister('(')).toMatchObject({ ok: false, error: { kind: 'query', status: 200 } });
	});

	it('reads one register record by its leading file number', async () => {
		const { host, fetch } = linked(() => new Response(fixture('patent_info.xml')));
		const result = await createConnectors(host).dpma.getRegisterInfo(' 100273602 ');
		expect(result).toMatchObject({ ok: true, data: { applicationNumber: '10027360.2' } });
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/getRegisterInfo/100273602`);
	});

	it('refuses a value that cannot be a leading file number without a request', async () => {
		const { host, fetch } = linked(() => new Response(''));
		for (const value of ['10 2019 105 526.1', '../version', '']) {
			expect(await createConnectors(host).dpma.getRegisterInfo(value)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		}
		expect(fetch).not.toHaveBeenCalled();
	});

	it('reports a file that the DPMA does not have', async () => {
		const { host } = linked(() => new Response(fixture('data_not_available.xml')));
		expect(await createConnectors(host).dpma.getRegisterInfo('100273602')).toMatchObject({ ok: false, error: { kind: 'not_available', message: 'Data not available' } });
		const missing = linked(() => new Response('', { status: 404 }));
		expect(await createConnectors(missing.host).dpma.getRegisterInfo('100273602')).toMatchObject({ ok: false, error: { kind: 'not_available', status: 404 } });
	});

	it('reports an answer that is not a register record as malformed', async () => {
		const { host } = linked(() => new Response('<html>maintenance</html>'));
		expect(await createConnectors(host).dpma.getRegisterInfo('100273602')).toMatchObject({ ok: false, error: { kind: 'malformed', status: 200 } });
	});

	it('downloads a register extract as bytes', async () => {
		const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
		const { host, fetch } = linked(() => new Response(zip));
		const result = await createConnectors(host).dpma.getRegisterExtract('2026-11-16', 'daily');
		expect(result).toEqual({ ok: true, data: zip });
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/getRegisterabzuege/2026-11-16/daily`);
	});

	it('sends a leap day', async () => {
		const { host, fetch } = linked(() => new Response(fixture('data_not_available.xml')));
		await createConnectors(host).dpma.getRegisterExtract('2024-02-29', 'daily');
		expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/getRegisterabzuege/2024-02-29/daily`);
	});

	it('reports an extract that is a failure answer, and refuses a bad date or period', async () => {
		const { host, fetch } = linked(() => new Response(fixture('data_not_available.xml')));
		const { dpma } = createConnectors(host);
		expect(await dpma.getRegisterExtract('2026-11-16', 'weekly')).toMatchObject({ ok: false, error: { kind: 'not_available' } });
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(await dpma.getRegisterExtract('16.11.2026', 'daily')).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		for (const date of ['2025-02-30', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00']) {
			expect(await dpma.getRegisterExtract(date, 'daily')).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		}
		expect(await dpma.getRegisterExtract('2026-11-16', 'hourly' as never)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('reports an HTTP failure and a network failure as upstream', async () => {
		const down = linked(() => new Response('Service Unavailable', { status: 503 }));
		expect(await createConnectors(down.host).dpma.getVersion()).toEqual({ ok: false, error: { kind: 'upstream', message: 'DPMA answered HTTP 503', status: 503 } });
		const offline = linked(() => {
			throw new TypeError('fetch failed');
		});
		expect(await createConnectors(offline.host).dpma.getVersion()).toMatchObject({ ok: false, error: { kind: 'upstream' } });
	});

	describe('a refusal for too many calls (HTTP 429)', () => {
		const tooMany = (headers: Record<string, string> = {}, now?: number) => {
			const fetch = vi.fn(async () => new Response('Too Many Requests', { status: 429, headers }));
			return createConnectors(createFakeHost({ fetch, now, credentials: { dpma: hostCredentials<'dpma'>({ username: 'testuser', password: 'testuser' }) } })).dpma;
		};

		it('is rate_limited, with the wait in seconds that the DPMA asks for', async () => {
			expect(await tooMany({ 'Retry-After': '30' }).getVersion()).toEqual({
				ok: false,
				error: { kind: 'rate_limited', message: 'DPMA refused the call: too many calls (HTTP 429). Try again in 30 seconds.', status: 429, retryAfterSeconds: 30 },
			});
		});

		it('reads a Retry-After date as seconds from now', async () => {
			const now = Date.parse('2026-12-07T10:00:00Z');
			const result = await tooMany({ 'Retry-After': 'Mon, 07 Dec 2026 10:02:00 GMT' }, now).searchRegister('TI=Motor');
			expect(result).toMatchObject({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 120 } });
		});

		it('has no wait when the DPMA names none', async () => {
			const result = await tooMany().getRegisterInfo('100273602');
			expect(result).toEqual({ ok: false, error: { kind: 'rate_limited', message: 'DPMA refused the call: too many calls (HTTP 429).', status: 429 } });
		});

		it('keeps a 503 as upstream, with the wait when the DPMA names one', async () => {
			const fetch = vi.fn(async () => new Response('Service Unavailable', { status: 503, headers: { 'Retry-After': '120' } }));
			const { dpma } = createConnectors(createFakeHost({ fetch, credentials: { dpma: hostCredentials<'dpma'>({ username: 'testuser', password: 'testuser' }) } }));
			expect(await dpma.getVersion()).toEqual({ ok: false, error: { kind: 'upstream', message: 'DPMA answered HTTP 503. Try again in 120 seconds.', status: 503, retryAfterSeconds: 120 } });
			expect(fetch).toHaveBeenCalledTimes(1);
		});

		it('is the same for a download, buffered or streamed', async () => {
			const dpma = tooMany({ 'Retry-After': '5' });
			expect(await dpma.getRegisterExtract('2026-11-16', 'daily')).toMatchObject({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 5 } });
			expect(await dpma.streamWeeklyDownload('patentSpecificationsXml', 2026, 46)).toMatchObject({ ok: false, error: { kind: 'rate_limited', retryAfterSeconds: 5 } });
		});
	});

	it('sends nothing for a caller that is gone', async () => {
		const { host, fetch } = linked(() => new Response(fixture('version.txt')));
		host.callerSignal = AbortSignal.abort();
		await expect(createConnectors(host).dpma.getVersion()).rejects.toBeInstanceOf(ClientGoneError);
		expect(fetch).not.toHaveBeenCalled();
	});

	describe('the lookup by publication number', () => {
		function router(search: string, info: string) {
			return linked((url) => new Response(fixture(url.includes('/search/') ? search : info)));
		}

		it('runs one search and one fetch of the file number of the hit', async () => {
			const { host, fetch } = router('patent_search_ep.xml', 'patent_info_ep_application.xml');
			const result = await createConnectors(host).dpma.getRegisterInfoByPublicationNumber(' ep 4780303 a1 ');
			expect(result).toMatchObject({ ok: true, data: { applicationNumber: '24783466.6', applicationReferences: [{ country: 'EP', number: '24783466.6', date: '2024-09-17' }, { country: 'WO' }] } });
			expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${BASE}/search/${encodeURIComponent('PN=EP4780303A1')}`, `${BASE}/getRegisterInfo/E247834666`]);
		});

		it('fetches a PCT file number of a hit as the register gives it', async () => {
			const { host, fetch } = router('patent_search_pct.xml', 'patent_info_pct.xml');
			const result = await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('WO2020001234A1');
			expect(result).toMatchObject({ ok: true, data: { applicationReferences: [{ country: 'WO', number: 'PCT/CN2019/089592' }] } });
			expect(fetch.mock.calls[1]![0]).toBe(`${BASE}/getRegisterInfo/CN2019089592`);
		});

		it('reports a publication number that no file has', async () => {
			const { host, fetch } = router('patent_search_empty.xml', 'patent_info.xml');
			expect(await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('DE999999999A1')).toMatchObject({ ok: false, error: { kind: 'not_available' } });
			expect(fetch).toHaveBeenCalledTimes(1);
		});

		it('refuses a value that is not a publication number without a request', async () => {
			const { host, fetch } = router('patent_search.xml', 'patent_info.xml');
			for (const value of ['DENOTREAL', 'PN=DE1 ODER TI=x', '']) {
				expect(await createConnectors(host).dpma.getRegisterInfoByPublicationNumber(value)).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
			}
			expect(fetch).not.toHaveBeenCalled();
		});

		/** A hit list with these leading file numbers. */
		function hitList(numbers: readonly string[], limited = false): string {
			const records = numbers.map((number) => `<PatentHitListRecord><leading-registered-number>${number}</leading-registered-number></PatentHitListRecord>`).join('');
			return `<?xml version='1.0' encoding='utf-8'?><PatentHitList HitCount="${numbers.length}"${limited ? ' maxHitsReached="true"' : ''}>${records}</PatentHitList>`;
		}

		/** A DPMA that answers the search with `search` and each file number with its record. */
		function files(search: string, records: Readonly<Record<string, string>>, fallback = 'patent_info_dd.xml') {
			return linked((url) => {
				if (url.includes('/search/')) return new Response(search);
				const number = url.slice(url.lastIndexOf('/') + 1);
				return new Response(fixture(records[number] ?? fallback));
			});
		}

		it('takes the third of four hits when only the third has the publication', async () => {
			const { host, fetch } = files(fixture('patent_search.xml'), { '83084088': 'patent_info.xml' });
			const result = await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('DE10027360');
			expect(result).toMatchObject({ ok: true, data: { applicationNumber: '10027360.2' } });
			expect(fetch.mock.calls.slice(1).map(([url]) => url)).toEqual(['82337144', '83032274', '83084088'].map((number) => `${BASE}/getRegisterInfo/${number}`));
		});

		it('matches a request with no kind code to any kind', async () => {
			const { host } = files(fixture('patent_search_limited.xml'), {});
			const result = await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('DD136869');
			expect(result).toMatchObject({ ok: true, data: { publications: [{ kind: 'A1' }, { kind: 'B1' }] } });
		});

		it('refuses a hit that has another kind code', async () => {
			const { host } = files(hitList(['DD136869']), {});
			const result = await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('DD136869C5');
			expect(result).toMatchObject({ ok: false, error: { kind: 'not_available' } });
		});

		it('reports not_available, with the number, when no hit has the publication', async () => {
			const { host, fetch } = files(fixture('patent_search.xml'), {});
			const result = await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('de 100 27 360 a1');
			expect(result).toMatchObject({ ok: false, error: { kind: 'not_available' } });
			if (!result.ok) expect(result.error.message).toContain('DE10027360A1');
			expect(fetch).toHaveBeenCalledTimes(5);
		});

		it('reads at most five distinct files, and says when the list was cut', async () => {
			const numbers = ['10000001', '10000001', '10000002', '10000003', '10000004', '10000005', '10000006', '10000007'];
			const { host, fetch } = files(hitList(numbers, true), { '10000007': 'patent_info.xml' });
			const result = await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('DE10027360A1');
			expect(result).toMatchObject({ ok: false, error: { kind: 'not_available' } });
			if (!result.ok) expect(result.error.message).toMatch(/5 files/);
			expect(fetch.mock.calls.slice(1).map(([url]) => String(url).slice(-8))).toEqual(['10000001', '10000002', '10000003', '10000004', '10000005']);
		});

		it('gives the failure of the fetch after one search', async () => {
			const { host, fetch } = router('patent_search_ep.xml', 'patent_info_invalid_input.xml');
			expect(await createConnectors(host).dpma.getRegisterInfoByPublicationNumber('EP4780303A1')).toMatchObject({ ok: false, error: { kind: 'bad_input', status: 200 } });
			expect(fetch).toHaveBeenCalledTimes(2);
		});
	});

	describe('lookupRegisterRecord', () => {
		it('fetches a file number directly, in upper case', async () => {
			for (const value of ['E247834666', 'e247834666']) {
				const { host, fetch } = linked(() => new Response(fixture('patent_info_ep_application.xml')));
				const result = await createConnectors(host).dpma.lookupRegisterRecord(value);
				expect(result).toMatchObject({ ok: true, data: { title: 'SYSTEM UND VERFAHREN ZUR ANREGUNG UND DETEKTION VON FLUORESZENZINDIKATOREN' } });
				expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${BASE}/getRegisterInfo/E247834666`]);
			}
		});

		it('resolves a publication number with one search first', async () => {
			const { host, fetch } = linked((url) => new Response(fixture(url.includes('/search/') ? 'patent_search.xml' : 'patent_info.xml')));
			const result = await createConnectors(host).dpma.lookupRegisterRecord('DE10027360A1');
			expect(result).toMatchObject({ ok: true, data: { applicationNumber: '10027360.2' } });
			expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${BASE}/search/${encodeURIComponent('PN=DE10027360A1')}`, `${BASE}/getRegisterInfo/82337144`]);
		});

		it('does not give the record of another publication (the break test)', async () => {
			const { host } = linked((url) => new Response(fixture(url.includes('/search/') ? 'patent_search.xml' : 'patent_info.xml')));
			const result = await createConnectors(host).dpma.lookupRegisterRecord('DE10027362C2');
			expect(result).toMatchObject({ ok: false, error: { kind: 'not_available' } });
		});
	});
});
