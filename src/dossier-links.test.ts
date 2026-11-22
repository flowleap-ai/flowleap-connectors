/*---------------------------------------------------------------------------------------------
 *  Dossier links (./dossier-links.ts): one test per office rule. Each deep
 *  link here is the URL that the rule's comment names as checked or sourced.
 *--------------------------------------------------------------------------------------------*/

import { describe, expect, it } from 'vitest';
import {
	DOSSIER_NOTE,
	DOSSIER_OFFICES,
	dossierLink,
	dossierOffices,
	globalDossierLink,
	patentscopeDocId,
} from './dossier-links.js';

describe('dossierLink', () => {
	it('EP: the Register "All documents" tab, from the DOCDB application number', () => {
		const link = dossierLink({
			application: 'EP14170383 (A)',
			representativePublication: 'EP2784162B1',
			publications: ['EP2784162A1', 'EP2784162B1'],
		});
		expect(link).toEqual({
			office: 'EP',
			label: 'European Patent Register',
			url: 'https://register.epo.org/application?number=EP14170383&lng=en&tab=doclist',
			content: expect.stringContaining('All documents in the file'),
			deepLink: true,
		});
	});

	it('EP: keeps the leading zero of the application number', () => {
		expect(dossierLink({ application: 'EP09250131 (A)', representativePublication: 'EP2110298B1' })?.url).toBe(
			'https://register.epo.org/application?number=EP09250131&lng=en&tab=doclist'
		);
	});

	it('EP: with a publication number only, the search page (the Register link needs the application number)', () => {
		const link = dossierLink({ representativePublication: 'EP2784162B1' });
		expect(link).toMatchObject({ office: 'EP', url: 'https://register.epo.org/', deepLink: false });
		expect(link?.content).toContain('search for EP2784162B1');
		expect(link?.content).toContain('All documents');
	});

	it('WO: the PATENTSCOPE "Documents" tab, from the publication number', () => {
		expect(dossierLink({ application: 'WO2013US74825 (W)', representativePublication: 'WO2014093661A2' })).toMatchObject({
			office: 'WO',
			label: 'WIPO PATENTSCOPE',
			url: 'https://patentscope.wipo.int/search/en/detail.jsf?docId=WO2014093661&tab=PCTDOCUMENTS',
			deepLink: true,
		});
	});

	it('WO: an old 2-digit-year number gets the 4-digit year and a 6-digit serial', () => {
		expect(patentscopeDocId('9951190')).toBe('WO1999051190');
		expect(patentscopeDocId('03045304')).toBe('WO2003045304');
		expect(patentscopeDocId('0112345')).toBe('WO2001012345');
		expect(patentscopeDocId('2014093661')).toBe('WO2014093661');
		expect(patentscopeDocId('123')).toBeNull();
		expect(dossierLink({ representativePublication: 'WO9951190A1' })?.url).toBe(
			'https://patentscope.wipo.int/search/en/detail.jsf?docId=WO1999051190&tab=PCTDOCUMENTS'
		);
	});

	it('US: the Patent Center search page, never a link made from the DOCDB application number', () => {
		const link = dossierLink({
			application: 'US10374408 (A)',
			representativePublication: 'US7722129B2',
			publications: ['US2009261648A1', 'US7722129B2'],
		});
		expect(link).toMatchObject({ office: 'US', url: 'https://patentcenter.uspto.gov/', deepLink: false });
		expect(link?.url).not.toContain('10374408');
		expect(link?.content).toContain('get_application_documents');
	});

	it('JP: a grant is type 15, a publication of an unexamined application is type 11', () => {
		expect(dossierLink({ representativePublication: 'JP6738728B2', publications: ['JP2016524472A', 'JP6738728B2'] })).toMatchObject({
			office: 'JP',
			label: 'J-PlatPat',
			url: 'https://www.j-platpat.inpit.go.jp/c1801/PU/JP-6738728/15/en',
			deepLink: true,
		});
		expect(dossierLink({ representativePublication: 'JP2016528890A' })?.url).toBe(
			'https://www.j-platpat.inpit.go.jp/c1801/PU/JP-2016-528890/11/en'
		);
	});

	it('JP: a number form without a rule gets the search page', () => {
		for (const number of ['JPH09123456A', 'JP3012345U', 'JP2014093661A1']) {
			expect(dossierLink({ representativePublication: number, application: 'JP20150000001 (A)' })).toMatchObject({
				office: 'JP',
				url: 'https://www.j-platpat.inpit.go.jp/',
				deepLink: false,
			});
		}
	});

	it('KR: the KIPRIS DOI, from the DOCDB application number and its kind', () => {
		expect(dossierLink({ application: 'KR20187021451 (A)', representativePublication: 'KR20180099768A' })).toMatchObject({
			office: 'KR',
			label: 'KIPRIS',
			url: 'https://doi.org/10.8080/1020187021451',
			deepLink: true,
		});
		expect(dossierLink({ application: 'KR20120001234 (U)', representativePublication: 'KR20130000001U' })?.url).toBe(
			'https://doi.org/10.8080/2020120001234'
		);
	});

	it('KR: never from the publication number; an unknown application form gets the search page', () => {
		for (const application of [null, 'KR930012345 (A)', 'KR20187021451 (B1)', 'KR20187021451']) {
			expect(dossierLink({ application, representativePublication: 'KR102338449B1' })).toMatchObject({
				office: 'KR',
				url: 'https://www.kipris.or.kr/',
				deepLink: false,
			});
		}
	});

	it('CN: the CPQuery search page, and the phrase says that a sign-in is necessary', () => {
		const link = dossierLink({ application: 'CN201480026276 (A)', representativePublication: 'CN105408483A' });
		expect(link).toMatchObject({ office: 'CN', url: 'https://cpquery.cponline.cnipa.gov.cn/', deepLink: false });
		expect(link?.content).toContain('CNIPA account necessary');
		expect(link?.content).toContain('Global Dossier');
	});

	it('CA, AU, GB: the register page of the office, from the publication number', () => {
		expect(dossierLink({ representativePublication: 'CA2969619A1' })?.url).toBe(
			'https://brevets-patents.ic.gc.ca/opic-cipo/cpd/eng/patent/2969619/summary.html'
		);
		expect(dossierLink({ representativePublication: 'AU2015280069B2' })?.url).toBe(
			'https://ipsearch.ipaustralia.gov.au/patents/2015280069'
		);
		expect(dossierLink({ representativePublication: 'GB2500000A' })?.url).toBe(
			'https://www.search-for-intellectual-property.service.gov.uk/GB2500000'
		);
	});

	it('AU: an old number form gets the search page', () => {
		expect(dossierLink({ representativePublication: 'AU698739B2' })).toMatchObject({
			url: 'https://ipsearch.ipaustralia.gov.au/patents/',
			deepLink: false,
		});
	});

	it('an office without a rule, and a member without a number, get no link', () => {
		expect(dossierLink({ application: 'DE102015000001 (A)', representativePublication: 'DE102015000001A1' })).toBeNull();
		expect(dossierLink({ representativePublication: 'IL241462A0' })).toBeNull();
		expect(dossierLink({ application: null, representativePublication: null, publications: [] })).toBeNull();
		expect(dossierLink({})).toBeNull();
	});

	it('takes the office from the application when the member has no publication', () => {
		expect(dossierLink({ application: 'EP20152702 (A)', representativePublication: null, publications: [] })?.url).toBe(
			'https://register.epo.org/application?number=EP20152702&lng=en&tab=doclist'
		);
	});

	it('every link is https and every phrase is short', () => {
		const members = [
			{ application: 'EP14170383 (A)', representativePublication: 'EP2784162B1' },
			{ representativePublication: 'EP2784162B1' },
			{ representativePublication: 'WO2014093661A2' },
			{ representativePublication: 'US8697359B1' },
			{ representativePublication: 'JP6738728B2' },
			{ application: 'KR20187021451 (A)', representativePublication: 'KR20180099768A' },
			{ representativePublication: 'CN105408483A' },
			{ representativePublication: 'CA2969619A1' },
			{ representativePublication: 'AU2015280069B2' },
			{ representativePublication: 'GB2500000A' },
		];
		for (const member of members) {
			const link = dossierLink(member);
			expect(link?.url).toMatch(/^https:\/\//);
			expect(link?.content.length).toBeLessThan(160);
		}
	});
});

describe('dossierOffices', () => {
	it('gives the phrases and the search page once per office, and leaves out an office without a rule', () => {
		const offices = dossierOffices(['ep', 'US', 'DE']);
		expect(Object.keys(offices)).toEqual(['EP', 'US']);
		expect(offices.EP).toEqual({
			label: 'European Patent Register',
			content: expect.stringContaining('All documents'),
			searchUrl: 'https://register.epo.org/',
			searchContent: expect.any(String),
		});
	});

	it('has a rule for each office that the docs name', () => {
		expect([...DOSSIER_OFFICES].sort()).toEqual(['AU', 'CA', 'CN', 'EP', 'GB', 'JP', 'KR', 'US', 'WO']);
	});
});

describe('globalDossierLink', () => {
	it('uses an EP member first', () => {
		const link = globalDossierLink([
			{ representativePublication: 'US8697359B1' },
			{ application: 'EP14170383 (A)', representativePublication: 'EP2784162B1' },
		]);
		expect(link).toMatchObject({
			office: 'IP5',
			label: 'USPTO Global Dossier',
			url: 'https://globaldossier.uspto.gov/result/publication/EP/2784162/1',
		});
		expect(link?.content).toContain('USPTO.gov account');
		expect(link?.content).toContain('search there for EP publication 2784162');
	});

	it('then a US grant, then a US pre-grant publication with the zero that DOCDB drops', () => {
		expect(globalDossierLink([{ representativePublication: 'US8697359B1' }])?.url).toBe(
			'https://globaldossier.uspto.gov/result/patent/US/8697359/1'
		);
		expect(globalDossierLink([{ representativePublication: 'US2009261648A1' }])?.url).toBe(
			'https://globaldossier.uspto.gov/result/publication/US/20090261648/1'
		);
		expect(globalDossierLink([{ representativePublication: 'US20140186919A1' }])?.url).toBe(
			'https://globaldossier.uspto.gov/result/publication/US/20140186919/1'
		);
	});

	it('gives no link for a family without an EP or US member', () => {
		expect(globalDossierLink([{ representativePublication: 'JP6738728B2' }, { representativePublication: 'CN105408483A' }])).toBeNull();
		expect(globalDossierLink([])).toBeNull();
	});
});

describe('DOSSIER_NOTE', () => {
	it('says who opens the link, that the agent does not fetch it, and how the agent reads the PDF', () => {
		expect(DOSSIER_NOTE).toContain('HUMAN');
		expect(DOSSIER_NOTE).toContain('do not fetch');
		expect(DOSSIER_NOTE).toContain('`ocr`');
	});
});
