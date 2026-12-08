import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseStringPromise } from 'xml2js';
import { describe, expect, it } from 'vitest';
import type { DpmaRegisterRecord } from './types.js';
import { parseDpmaRegisterRecord } from './wire.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)), 'utf8');

async function record(name: string): Promise<DpmaRegisterRecord> {
	const parsed = await parseDpmaRegisterRecord(fixture(name));
	if (!parsed.ok) throw new Error(parsed.error.message);
	return parsed.data;
}

const RECORD_FIXTURES = [
	'patent_info.xml',
	'patent_info_dd.xml',
	'patent_info_de_pct_national.xml',
	'patent_info_de_related_documents.xml',
	'patent_info_ep_application.xml',
	'patent_info_ep_granted.xml',
	'patent_info_pct.xml',
];

describe('the register record: references', () => {
	it('keeps every application reference in document order', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.applicationNumber).toBe('602016064775.3');
		expect(granted.applicationReferences).toEqual([
			{ country: 'DE', number: '602016064775.3', date: '2016-09-23' },
			{ country: 'EP', number: '16916553.7', date: '2016-09-23' },
			{ country: 'WO', number: 'PCT/CN2016/099943', date: '2016-09-23' },
		]);
		const pct = await record('patent_info_pct.xml');
		expect(pct.applicationReferences).toEqual([{ country: 'WO', number: 'PCT/CN2019/089592', date: '2019-05-31' }]);
	});

	it('reads the EP and WO publishing and filing data', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.regionalPublications).toEqual([
			{ country: 'EP', number: '3500000' },
			{ country: 'WO', number: '2018053814' },
		]);
		// A filing entry has only a country and a date.
		expect(granted.regionalFilings).toEqual([
			{ country: 'EP', date: '2016-09-23' },
			{ country: 'WO', date: '2016-09-23' },
		]);
		expect((await record('patent_info.xml')).regionalPublications).toEqual([]);
	});

	it('reads the designated regions with their states', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.designatedRegions).toHaveLength(1);
		expect(granted.designatedRegions[0]!.region).toBe('EP');
		expect(granted.designatedRegions[0]!.states).toHaveLength(38);
		expect(granted.designatedRegions[0]!.states.slice(0, 3)).toEqual(['AL', 'AT', 'BE']);
		expect((await record('patent_info.xml')).designatedRegions).toEqual([]);
	});

	it('keeps the sequence of a publication', async () => {
		const dd = await record('patent_info_dd.xml');
		expect(dd.publications).toEqual([
			{ sequence: '1', country: 'DD', number: '000000136869', kind: 'A1' },
			{ sequence: '2', country: 'DD', number: '000000136869', kind: 'B1' },
		]);
	});
});

describe('the register record: title, classes and parties', () => {
	it('reads the language of the title', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.title).toBe('VERFAHREN ZUR ÜBERTRAGUNG VON SRS, NETZWERKVORRICHTUNG UND ENDGERÄTEVORRICHTUNG');
		expect(granted.titleLanguage).toBe('DE');
	});

	it('reads the full classifications, not only the symbols', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.ipc).toEqual(['H04L0005000000', 'H04W0072040000']);
		expect(granted.classifications).toEqual([
			{ sequence: '1', symbol: 'H04L0005000000', versionIndicator: '2006.01' },
			{ sequence: '2', symbol: 'H04W0072040000', versionIndicator: '2023.01' },
		]);
	});

	it('reads the correspondence party, the agent type and the party attributes', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.correspondence).toEqual({
			text: 'Novagraaf Brevets, 92665 Asnières-sur-Seine cedex, FR',
			name: 'Novagraaf Brevets',
			address: '92665 Asnières-sur-Seine cedex',
			country: 'FR',
		});
		expect(granted.agentType).toBe('vertreter');
		expect(granted.applicants[0]).toMatchObject({ sequence: '1', appType: 'applicant', address: 'Guangdong', country: 'CN' });
		expect(granted.agents[0]).toMatchObject({ sequence: '1', name: 'Novagraaf Brevets' });
		expect((await record('patent_info_pct.xml')).correspondence).toBeUndefined();
	});

	it('keeps the sequence of a priority claim', async () => {
		const national = await record('patent_info_de_pct_national.xml');
		expect(national.priorities).toEqual([{ sequence: '1', country: 'JP', date: '2018-03-09', number: '2018042795' }]);
	});
});

describe('the register record: office-specific data', () => {
	it('reads the next fee and its due date', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.dueDate).toBe('2027-09-30');
		expect(granted.dueDateFee).toBe('pat-zer-jahr-12');
		const lapsed = await record('patent_info.xml');
		expect(lapsed.dueDate).toBeUndefined();
		expect(lapsed.dueDateFee).toBeUndefined();
	});

	it('reads the grant date, the national filing date and the EP publication language', async () => {
		const granted = await record('patent_info_ep_granted.xml');
		expect(granted.grantPublicationDate).toBe('2021-10-06');
		expect(granted.nationalFilingDate).toBe('2016-09-23');
		expect(granted.publicationLanguageEp).toBe('EN - Englisch');
		expect(granted.publicationLanguageWo).toBeUndefined();
	});

	it('reads the PCT national-phase entry date and the WO publication language', async () => {
		const national = await record('patent_info_de_pct_national.xml');
		expect(national.pctNationalPhaseEntryDate).toBe('2020-09-09');
		expect(national.publicationLanguageWo).toBe('JP - Japanisch');
		expect(national.dueDate).toBe('2027-03-31');
		expect(national.dueDateFee).toBe('pat-zer-jahr-9');
	});
});

describe('the register record: citations and related documents', () => {
	it('reads the patent citations with their relevance', async () => {
		const related = await record('patent_info_de_related_documents.xml');
		expect(related.citations).toEqual([
			{ sequence: '1', nonPatent: false, docNumber: 'EP000001463074A1', relevance: ['X'] },
			{ sequence: '2', nonPatent: false, docNumber: 'DE102019103531A1', relevance: ['X'] },
		]);
		expect(related.referencesCitedHash).toBeUndefined();
	});

	it('reads non-patent citations and the hash of the citation list', async () => {
		// No recorded answer has an nplcit. This body follows NplcitType and
		// ReferencesCitedType of DE-PATGBM-RegisterExt.xsd.
		const body = fixture('patent_info_de_related_documents.xml').replace(
			'<references-cited>',
			'<references-cited hash="abc123"><citation><nplcit sequence="3"><text>MÜLLER, A.: Blitzschutz. 2018, S. 1-5</text><relevance-ind>Y</relevance-ind><relevance-ind>A</relevance-ind></nplcit></citation>',
		);
		const parsed = await parseDpmaRegisterRecord(body);
		if (!parsed.ok) throw new Error(parsed.error.message);
		expect(parsed.data.referencesCitedHash).toBe('abc123');
		expect(parsed.data.citations[0]).toEqual({ sequence: '3', nonPatent: true, text: 'MÜLLER, A.: Blitzschutz. 2018, S. 1-5', relevance: ['Y', 'A'] });
		expect(parsed.data.citations).toHaveLength(3);
	});

	it('reads the related documents with parent and child files', async () => {
		const related = await record('patent_info_de_related_documents.xml');
		expect(related.relatedDocuments).toEqual([
			{
				type: 'utility-model-basis',
				parents: [{ country: 'DE', number: '1020190032535' }],
				children: [
					{ country: 'DE', number: '2020191033215' },
					{ country: 'DE', number: '2020190056556' },
				],
			},
			{ type: 'division', parents: [{ country: 'DE', number: '1020191067375' }], children: [{ country: 'DE', number: '1020190032535' }] },
		]);
		expect((await record('patent_info_ep_granted.xml')).relatedDocuments).toEqual([]);
	});
});

describe('the register record: events', () => {
	it('reads the whole publication info and the update date of an event', async () => {
		const related = await record('patent_info_de_related_documents.xml');
		expect(related.events[0]).toMatchObject({
			procedure: 'pruefungsverfahren',
			status: 'R012',
			date: '2025-12-10',
			publicationDate: '2026-02-12',
			publication: { issueNumber: '7', year: '2026', date: '2026-02-12', type: 'kleinteile-publikation', part: 'teil-2' },
			lastRegisterUpdate: '2026-01-29',
		});
	});

	it('reads a change of applicant with the old and the new parties', async () => {
		const related = await record('patent_info_de_related_documents.xml');
		const change = related.events.find((event) => event.status === 'R081' && event.date === '2022-02-25');
		expect(change).toMatchObject({
			procedure: 'anmelderaenderung',
			applicants: ['DEHN SE, 92318 Neumarkt, DE'],
			applicantParties: [{ text: 'DEHN SE, 92318 Neumarkt, DE', name: 'DEHN SE', address: '92318 Neumarkt', country: 'DE' }],
			previousApplicants: ['DEHN SE + Co KG, 92318 Neumarkt, DE'],
			previousApplicantParties: [{ name: 'DEHN SE + Co KG' }],
		});
	});

	it('reads a change of representative', async () => {
		const related = await record('patent_info_de_related_documents.xml');
		const change = related.events.find((event) => event.status === 'R082');
		expect(change).toMatchObject({
			procedure: 'vertreteraenderung',
			representative: 'Prinz & Partner mbB Patent- und Rechtsanwälte, 80335 München, DE',
			representativeParties: [{ name: 'Prinz & Partner mbB Patent- und Rechtsanwälte', country: 'DE' }],
			representativeType: 'vertreter',
			previousRepresentative: 'Meissner Bolte Patentanwälte Rechtsanwälte Partnerschaft mbB, 80538 München, DE',
		});
	});

	it('gives no party fields to an event that changes no party', async () => {
		const related = await record('patent_info_de_related_documents.xml');
		expect(related.events[0]!.applicants).toBeUndefined();
		expect(related.events[0]!.representativeParties).toBeUndefined();
	});

	it('keeps an event whose date-of-procedural-status is absent (minOccurs="0" in the XSD)', async () => {
		const body = fixture('patent_info.xml').replace(
			'<events>',
			'<events><event-data><type-of-procedure>verwaltungsverfahren</type-of-procedure><procedural-status>R999</procedural-status></event-data>',
		);
		const parsed = await parseDpmaRegisterRecord(body);
		if (!parsed.ok) throw new Error(parsed.error.message);
		expect(parsed.data.events[0]).toEqual({ procedure: 'verwaltungsverfahren', status: 'R999', publishedDocuments: [] });
		expect(parsed.data.events).toHaveLength(6);
	});
});

/** Every element path and attribute of a parsed XML tree, with its text. */
function leaves(node: unknown, path: string, out: { path: string; value: string }[]): void {
	if (typeof node === 'string') {
		if (node.trim() !== '') out.push({ path, value: node.trim() });
		return;
	}
	if (Array.isArray(node)) {
		for (const child of node) leaves(child, path, out);
		return;
	}
	if (node === null || typeof node !== 'object') return;
	for (const [key, child] of Object.entries(node)) {
		if (key === '$') {
			for (const [name, value] of Object.entries(child as Record<string, string>)) {
				if (!name.startsWith('xmlns')) out.push({ path: `${path} @${name}`, value });
			}
		} else if (key === '_') {
			leaves(child, path, out);
		} else {
			leaves(child, `${path}/${key}`, out);
		}
	}
}

function values(node: unknown, out: Set<string>): Set<string> {
	if (typeof node === 'string') out.add(node);
	else if (Array.isArray(node)) for (const child of node) values(child, out);
	else if (node !== null && typeof node === 'object') for (const child of Object.values(node)) values(child, out);
	return out;
}

describe('the register record: no value is lost', () => {
	const xsd = fixture('DE-PATGBM-RegisterExt.xsd');
	const declared = new Set([...xsd.matchAll(/<xs:(?:element|attribute) name="([^"]+)"/g)].map((match) => match[1]!));

	it.each(RECORD_FIXTURES)('%s: each element and attribute is declared in the DPMA schema', async (name) => {
		const out: { path: string; value: string }[] = [];
		leaves(await parseStringPromise(fixture(name), { explicitArray: true, trim: true }), '', out);
		const unknown = out.map(({ path }) => path.split(/[/ @]+/).filter(Boolean)).flat().filter((part) => !declared.has(part));
		expect([...new Set(unknown)]).toEqual([]);
	});

	it.each(RECORD_FIXTURES)('%s: each text and attribute value is in the parsed record', async (name) => {
		const out: { path: string; value: string }[] = [];
		leaves(await parseStringPromise(fixture(name), { explicitArray: true, trim: true }), '', out);
		const parsed = values(await record(name), new Set());
		const lost = out.filter(({ value }) => !parsed.has(value)).map(({ path, value }) => `${path} = ${value}`);
		expect(lost).toEqual([]);
	});
});
