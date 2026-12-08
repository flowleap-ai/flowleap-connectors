import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseDpmaFailure, parseDpmaHitList, parseDpmaRegisterRecord } from './wire.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

describe('parseDpmaRegisterRecord', () => {
	it('reads the recorded register record of DE 100 27 360', async () => {
		const parsed = await parseDpmaRegisterRecord(fixture('patent_info.xml'));
		if (!parsed.ok) throw new Error(parsed.error.message);
		const record = parsed.data;
		expect(record.schemaVersion).toBe('0.10');
		expect(record.applicationNumber).toBe('10027360.2');
		expect(record.applicationDate).toBe('2000-06-02');
		expect(record.publications).toEqual([{ sequence: '1', country: 'DE', number: '000010027360', kind: 'A1' }]);
		expect(record.title).toBe('Dreh-Energieumsetzer für ein Hybrid-Elektrofahrzeug');
		expect(record.ipRightType).toBe('patent');
		expect(record.status).toBe('nicht-anhaengig-erloschen');
		expect(record.applicants).toEqual([
			{ text: 'DENSO CORPORATION, Kariya-city, Aichi-pref., JP', name: 'DENSO CORPORATION, Kariya-city', address: 'Aichi-pref.', country: 'JP', sequence: '1', appType: 'applicant' },
		]);
		expect(record.inventors).toHaveLength(1);
		expect(record.agents).toEqual([
			expect.objectContaining({ text: 'KUHNEN & WACKER Patent- und Rechtsanwaltsbüro, 85354 Freising, DE', name: 'KUHNEN & WACKER Patent- und Rechtsanwaltsbüro', country: 'DE' }),
		]);
		expect(record.priorities).toEqual([expect.objectContaining({ country: 'JP', date: '1999-06-04', number: '11158010' })]);
		expect(record.ipc).toEqual(['H02K0016000000']);
		expect(record.firstPublicationDate).toBe('2000-12-07');
		expect(record.lastRegisterUpdate).toBe('2017-06-21');
		expect(record.abstract).toMatch(/^Ein Dreh-Energieumsetzer/);
		expect(record.events.map((event) => event.status)).toEqual(['R000', 'R004', 'R119', 'R079', 'R200']);
		expect(record.events[4]).toEqual({
			procedure: 'publikationen',
			status: 'R200',
			date: '2000-12-07',
			publicationDate: '2000-12-07',
			publishedDocuments: ['DE000010027360A1'],
			publication: { issueNumber: '49', year: '2000', date: '2000-12-07', type: 'grossteile-publikation', part: 'teil-1' },
		});
	});

	it('answers malformed for a body that is not a register record', async () => {
		const parsed = await parseDpmaRegisterRecord('<other/>');
		expect(parsed).toMatchObject({ ok: false, error: { kind: 'malformed' } });
	});

	it('answers malformed for a body that is not XML', async () => {
		expect(await parseDpmaRegisterRecord('not xml <')).toMatchObject({ ok: false, error: { kind: 'malformed' } });
	});

	it('gives the failure that the body names', async () => {
		expect(await parseDpmaRegisterRecord(fixture('auth_error.xml'))).toEqual({ ok: false, error: { kind: 'auth', message: 'Authentification failed' } });
	});
});

describe('parseDpmaHitList', () => {
	it('reads the recorded hit list', async () => {
		const parsed = await parseDpmaHitList(fixture('patent_search.xml'));
		if (!parsed.ok) throw new Error(parsed.error.message);
		expect(parsed.data.hitCount).toBe(4);
		expect(parsed.data.limited).toBe(false);
		expect(parsed.data.hits).toHaveLength(4);
		expect(parsed.data.hits[0]).toEqual({
			leadingRegisteredNumber: '82337144',
			registeredNumber: 'G 82 33 714.4',
			type: 'Utility model',
			legalStatus: 'Not pending/lapsed',
			title: 'Elektrofahrzeug',
			applicationDate: '1982-12-01',
			publicationDate: '1983-02-24',
			registrationDate: '1983-02-24',
			applicants: ['ELO - MA - HG Peter Kurs Ing. VDI GmbH & Co, 75334 Straubenhardt, DE'],
			inventors: [],
			agent: 'Trappenberg, Hans, Pat.-Ing., 76185 Karlsruhe, DE',
			mainClassification: { symbol: 'B60K 1/00', edition: '1985.01' },
			furtherClassifications: [],
			numberClass: { system: 'DE', country: 'DE' },
		});
		expect(parsed.data.hits[2]?.furtherClassifications).toEqual([{ symbol: 'H01R 13/703', edition: '1985.01' }]);
		// The repository cut the list to 4 hits; the counters keep the 3923 hits of the search.
		expect(parsed.data).toMatchObject({ documentHits: 3923, databaseHits: 3923, documentHitsCounter: { text: '3923', maxHitsReached: false } });
		// The fourth hit is a patent with an inventor and an empty <agent>.
		expect(parsed.data.hits[3]).toMatchObject({ type: 'Patent', inventors: ['Ihle, Bernhard, W-7520 Bruchsal, DE'] });
		expect(parsed.data.hits[3]?.agent).toBeUndefined();
	});

	it('marks a list that the DPMA cut at the hit limit', async () => {
		const parsed = await parseDpmaHitList(fixture('patent_search_limited.xml'));
		if (!parsed.ok) throw new Error(parsed.error.message);
		expect(parsed.data.limited).toBe(true);
		expect(parsed.data.hitCount).toBe(10000);
		expect(parsed.data.hits.length).toBeGreaterThan(0);
		expect(parsed.data.hits[0]?.leadingRegisteredNumber).toBe('DD136869');
		// On a cut list the DPMA writes its notice in place of the document count.
		expect(parsed.data.documentHits).toBeUndefined();
		expect(parsed.data.documentHitsCounter).toEqual({
			text: 'Message_EN="Result list is limited  - Not all results are returned" Message_DE="Trefferliste wurde begrenzt  - Nicht alle Ergebnisse wurden zurückgeliefert."',
			maxHitsReached: true,
		});
		expect(parsed.data.databaseHits).toBe(129659);
		expect(parsed.data.messageEn).toBe('Result list is limited  - Not all results are returned');
	});

	it('marks a list as cut when only the database counter says so', async () => {
		const body = fixture('patent_search.xml').replace('<DatabaseHits>3923</DatabaseHits>', '<DatabaseHits maxHitsReched="true">3923</DatabaseHits>');
		expect(await parseDpmaHitList(body)).toMatchObject({ ok: true, data: { limited: true } });
	});

	it('reads the EP and PCT hits with their classes', async () => {
		const ep = await parseDpmaHitList(fixture('patent_search_ep.xml'));
		if (!ep.ok) throw new Error(ep.error.message);
		expect(ep.data.hits[0]).toMatchObject({
			leadingRegisteredNumber: 'E247834666',
			mainClassification: { symbol: 'A61B 5/00', edition: '2006.01' },
			furtherClassifications: [
				{ symbol: 'A61B 17/29', edition: '2006.01' },
				{ symbol: 'A61B 90/00', edition: '2016.01' },
			],
			// The hit has three inventors groups and no applicant.
			inventors: ['GUNN, Jonathan, Chicago, IL 60625, US', 'THROCKMORTON, Graham, A., Chicago, IL 60625, US', 'SHUKAIR, Shetha, Chicago, IL 60625, US'],
			applicants: [],
		});
		const pct = await parseDpmaHitList(fixture('patent_search_pct.xml'));
		expect(pct).toMatchObject({ ok: true, data: { hits: [{ leadingRegisteredNumber: 'CN2019089592', numberClass: { system: 'PCT', receivingOffice: 'CN' } }] } });
	});

	it('reads a refused value as bad input with the text of the DPMA', async () => {
		expect(await parseDpmaHitList(fixture('patent_search_invalid_input.xml'))).toEqual({
			ok: false,
			error: { kind: 'bad_input', message: "invalid input value 'E247834666'" },
		});
	});

	it('reads the HitList error form as a query failure', async () => {
		const body = '<?xml version="1.0" encoding="UTF-8"?><HitList><ErrorMessage>Message_EN="Syntax error"</ErrorMessage></HitList>';
		expect(await parseDpmaHitList(body)).toEqual({ ok: false, error: { kind: 'query', message: 'Message_EN="Syntax error"' } });
	});

	it('reads a list with no hit as an empty list, not as a failure', async () => {
		expect(await parseDpmaHitList(fixture('patent_search_empty.xml'))).toMatchObject({ ok: true, data: { hitCount: 0, limited: false, hits: [], documentHits: 0, databaseHits: 0 } });
	});

	it('reads a refused query as a query failure with the text of the DPMA', async () => {
		const parsed = await parseDpmaHitList(fixture('patent_search_error.xml'));
		expect(parsed).toMatchObject({ ok: false, error: { kind: 'query' } });
		if (!parsed.ok) expect(parsed.error.message).toContain('not admissible');
	});
});

describe('parseDpmaFailure', () => {
	it('reads a refused value as bad input, not as a refused login', async () => {
		expect(await parseDpmaFailure(fixture('patent_info_invalid_input.xml'))).toEqual({ kind: 'bad_input', message: "invalid input value ''" });
		expect(await parseDpmaRegisterRecord(fixture('patent_info_invalid_input.xml'))).toMatchObject({ ok: false, error: { kind: 'bad_input' } });
	});

	it('reads a Transaction failure of the patent service', async () => {
		const body = (code: string, text: string) =>
			`<Transaction><PatentTransactionBody><TransactionErrorDetails><TransactionError><TransactionErrorCode>${code}</TransactionErrorCode><TransactionErrorText>${text}</TransactionErrorText></TransactionError></TransactionErrorDetails></PatentTransactionBody></Transaction>`;
		expect(await parseDpmaFailure(body('E001', 'Data not available'))).toEqual({ kind: 'not_available', message: 'Data not available' });
		expect(await parseDpmaFailure(body('E999', 'Internal error'))).toEqual({ kind: 'upstream', message: 'Internal error (E999)' });
	});

	it('reads a refused login', async () => {
		expect(await parseDpmaFailure(fixture('auth_error.xml'))).toEqual({ kind: 'auth', message: 'Authentification failed' });
		expect(await parseDpmaFailure('<Error Message_DE="Authentifizierung fehlgeschlagen"/>')).toEqual({
			kind: 'auth',
			message: 'Authentifizierung fehlgeschlagen',
		});
	});

	it('does not misclassify non-auth Error envelopes as a refused login', async () => {
		expect(await parseDpmaFailure('<Error Message_DE="Nicht gefunden" Message_EN="Not found"/>')).toEqual({
			kind: 'not_available',
			message: 'Not found',
		});
		expect(await parseDpmaFailure('<Error Message_EN="No permission of user=sip for right=getPatentschriften"/>')).toEqual({
			kind: 'upstream',
			message: 'No permission of user=sip for right=getPatentschriften',
		});
		expect(await parseDpmaFailure('<Error Message_DE="" Message_EN=""/>')).toBeUndefined();
	});

	it('reads "data not available"', async () => {
		expect(await parseDpmaFailure(fixture('data_not_available.xml'))).toEqual({ kind: 'not_available', message: 'Data not available' });
	});

	it('answers undefined for a body that is not a failure', async () => {
		expect(await parseDpmaFailure(fixture('patent_search.xml'))).toBeUndefined();
		expect(await parseDpmaFailure(fixture('version.txt'))).toBeUndefined();
	});
});
