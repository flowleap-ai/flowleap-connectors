/*---------------------------------------------------------------------------------------------
 *  Dossier links — ONE definition of "where a human opens the file of this
 *  family member at its office".
 *
 *  FlowLeap serves the documents of a US file (the USPTO file wrapper). It does
 *  not serve the office action texts of other offices: no licence
 *  (docs/research/2026-11-22-non-us-file-history-sources.md). So each family
 *  member gets a link to the page of its office where a HUMAN can open the
 *  file and download a document. The agent can then read that PDF with the
 *  `ocr` tool. Nothing here fetches a page: this module is pure, it builds
 *  strings.
 *
 *  ── The rules ─────────────────────────────────────────────────────────────
 *  1. A link is a DEEP LINK (`deepLink: true`) only when the office has a URL
 *     format we read on a primary source or on the office's own page, and the
 *     number of the member has the format that URL needs. In every other case
 *     the link is the office's search page (`deepLink: false`) and `content`
 *     says so. We never make a URL from a guessed pattern.
 *  2. A DOCDB application number is not a filing number (#419, CONTEXT.md
 *     "DOCDB application number"). It is used here for two offices only, where
 *     DOCDB's format IS the office's own number: EP (EP09250131) and KR
 *     (yyyy + 7 digits, the national number without its 2-digit type prefix).
 *     Every other office is built from the publication number.
 *  3. "Checked" below means: a browser load on 2026-11-22 showed the right
 *     case. "Not checked" means the site refused an automated load (bot
 *     protection, a CAPTCHA, a sign-in or HTTP 429); the format then comes
 *     from the source named in the comment.
 *
 *  Both `get_family` and `get_prosecution_timeline` add these links AFTER the
 *  cache read, so no cached payload holds one and no shape version changes.
 *--------------------------------------------------------------------------------------------*/

import { parsePublicationNumber } from './patent-number.js';

/** A link to the page of an office where a human opens the file of an application. */
export interface DossierLink {
	/** Two-letter office code of the member (EP, US, WO, JP, …), or `IP5` for Global Dossier. */
	office: string;
	/** The name of the register or service. */
	label: string;
	/** The page a human opens in a browser. An agent does not fetch it. */
	url: string;
	/** One short phrase: what the page shows, and what the human must do there. */
	content: string;
	/** True when `url` opens the file of this application; false when it is the office's search page. */
	deepLink: boolean;
}

/** What a caller knows about one family member. Each field is optional. */
export interface DossierMember {
	/** DOCDB application number as `get_family` gives it, e.g. "EP09250131 (A)" or "KR20187021451 (A)". */
	application?: string | null;
	/** The number to cite for the member, e.g. "EP2110298B1". */
	representativePublication?: string | null;
	/** Every publication of the member that the read listed. */
	publications?: readonly string[] | null;
}

/** DOCDB application number "CC<digits> (K)" → its parts. */
function parseDocdbApplication(raw: string | null | undefined): { country: string; digits: string; kind: string } | null {
	const match = /^([A-Z]{2})(\d+)(?:\s*\(([A-Z]\d?)\))?$/.exec((raw ?? '').trim().toUpperCase());
	return match ? { country: match[1], digits: match[2], kind: match[3] ?? '' } : null;
}

/** The member's publications, the representative first, each parsed. */
function parsedPublications(member: DossierMember) {
	const numbers = [member.representativePublication, ...(member.publications ?? [])];
	return numbers.flatMap((number) => {
		const parsed = typeof number === 'string' ? parsePublicationNumber(number) : null;
		return parsed && !parsed.serialPrefix ? [parsed] : [];
	});
}

/** The office of a member: from its publications, else from its application. */
function officeOf(member: DossierMember): string | null {
	return parsedPublications(member)[0]?.country ?? parseDocdbApplication(member.application)?.country ?? null;
}

/** One office's rule: the names, the phrases, the search page and the deep link. */
interface OfficeRule {
	label: string;
	/** What the deep-link page shows. */
	content: string;
	/** The office's search page, for a member that gets no deep link. */
	searchUrl: string;
	/** What the human does on the search page after the search. */
	searchContent: string;
	/** The deep link for this member, or null when its number does not have the format the URL needs. */
	deepUrl(member: DossierMember): string | null;
}

/**
 * EP — European Patent Register, tab "All documents".
 *
 * Format: https://register.epo.org/application?number=EP<application number>&lng=en&tab=doclist
 * Source for `application?number=EP<application number>`: the EPO's own
 * decision pages link each file this way, e.g.
 * https://www.epo.org/en/boards-of-appeal/decisions/g190001ex1 →
 * register.epo.org/…/application?number=EP03793825. The number is the EP
 * APPLICATION number, 8 digits without the check digit; a publication number
 * is not documented for this parameter, so it is not used. DOCDB's EP
 * application format is that number (CONTEXT.md; OPS fixture
 * family-ep2110298.xml: EP 09250131).
 * `tab=doclist` is the "All documents" tab (file inspection).
 * Not checked: the Register has bot protection and is for human users only
 * (https://epo.org/en/service-support/ordering/fair-use).
 */
const EP: OfficeRule = {
	label: 'European Patent Register',
	content: 'All documents in the file (search opinion, communications, replies), as PDF. A person must pass a human check first.',
	searchUrl: 'https://register.epo.org/',
	searchContent: 'Then open the tab "All documents".',
	deepUrl(member) {
		const application = parseDocdbApplication(member.application);
		return application?.country === 'EP' && /^\d{8}$/.test(application.digits)
			? `https://register.epo.org/application?number=EP${application.digits}&lng=en&tab=doclist`
			: null;
	},
};

/**
 * WO — WIPO PATENTSCOPE, tab "Documents".
 *
 * Format: https://patentscope.wipo.int/search/en/detail.jsf?docId=WO<yyyy><6 digits>&tab=PCTDOCUMENTS
 * Source: PATENTSCOPE's own "PermaLink" on each record is
 * `detail.jsf?docId=WO2015038948`
 * (https://patentscope.wipo.int/search/en/detail.jsf?docId=WO2015038948), and
 * the record page writes its own language links with `&tab=PCTDOCUMENTS`.
 * The docId is the publication number with a 4-digit year and a 6-digit
 * serial. DOCDB writes old publications with a 2-digit year (WO9951190 is
 * WO/1999/051190), so those are changed to the 4-digit form.
 * Not checked: PATENTSCOPE gives a CAPTCHA to an automated load.
 */
const WO: OfficeRule = {
	label: 'WIPO PATENTSCOPE',
	content: 'The PCT documents (search report, written opinion of the ISA, IPRP), as PDF. It can ask for a CAPTCHA.',
	searchUrl: 'https://patentscope.wipo.int/search/en/search.jsf',
	searchContent: 'Then open the tab "Documents".',
	deepUrl(member) {
		for (const publication of parsedPublications(member)) {
			const docId = publication.country === 'WO' ? patentscopeDocId(publication.digits) : null;
			if (docId) return `https://patentscope.wipo.int/search/en/detail.jsf?docId=${docId}&tab=PCTDOCUMENTS`;
		}
		return null;
	},
};

/** WO publication digits → PATENTSCOPE docId, or null for a format this rule does not know. */
export function patentscopeDocId(digits: string): string | null {
	// 2004 and later: 4-digit year + 6 digits.
	if (/^(19|20)\d{8}$/.test(digits)) return `WO${digits}`;
	// Before: 2-digit year + 5 digits (to mid 2002) or + 6 digits (2002 and 2003).
	// The PCT started in 1978, so a year from 78 is 19yy.
	const old = /^(\d{2})(\d{5,6})$/.exec(digits);
	if (!old) return null;
	const year = Number(old[1]) >= 78 ? `19${old[1]}` : `20${old[1]}`;
	return `WO${year}${old[2].padStart(6, '0')}`;
}

/**
 * US — USPTO Patent Center.
 *
 * Patent Center has a direct link only by APPLICATION number
 * (https://patentcenter.uspto.gov/applications/<8 digits>/ifw/docs), and a
 * family member carries no US application number: DOCDB's US format is not a
 * filing number (#419). So a US member gets the search page only. The US file
 * is the one file FlowLeap serves, and the phrase names the tools.
 */
const US: OfficeRule = {
	label: 'USPTO Patent Center',
	content: 'All documents in the file wrapper, as PDF.',
	searchUrl: 'https://patentcenter.uspto.gov/',
	searchContent: 'FlowLeap serves this file: get_application_documents, read_application_document.',
	deepUrl: () => null,
};

/**
 * JP — J-PlatPat fixed address.
 *
 * Format: https://www.j-platpat.inpit.go.jp/c1801/PU/JP-<number>/<type>/en
 *   type 11 = publication of an unexamined application (kokai or kohyo, kind A): JP-2016-528890
 *   type 15 = registration (kind B1/B2, 7 digits):                               JP-6738728
 * Source: the page itself ("Japanese Patent/Utility Model Inquiry (Fixed
 * Address)") says "You can use the following URL for this page to share
 * information" and prints this URL.
 * Checked 2026-11-22: JP-6738728/15/en and JP-2016-528890/11/en open the case,
 * with the buttons "Details" and "OPD".
 * Other JP number forms (era years such as JPH09123456, examined publications
 * before 1996, utility models, domestic re-publications) get the search page.
 */
const JP: OfficeRule = {
	label: 'J-PlatPat',
	content: 'The JP case: "Details" shows the file history (Japanese), "OPD" the files of the family at the IP5 offices.',
	searchUrl: 'https://www.j-platpat.inpit.go.jp/',
	searchContent: 'Then open "Details" for the file history.',
	deepUrl(member) {
		for (const publication of parsedPublications(member)) {
			if (publication.country !== 'JP') continue;
			if (publication.kindLetter === 'B' && /^\d{7}$/.test(publication.digits)) {
				return `https://www.j-platpat.inpit.go.jp/c1801/PU/JP-${publication.digits}/15/en`;
			}
			if (publication.kind === 'A' && /^(19|20)\d{8}$/.test(publication.digits)) {
				const number = `${publication.digits.slice(0, 4)}-${publication.digits.slice(4)}`;
				return `https://www.j-platpat.inpit.go.jp/c1801/PU/JP-${number}/11/en`;
			}
		}
		return null;
	},
};

/**
 * KR — KIPRIS, through the DOI that KIPO gives each application.
 *
 * Format: https://doi.org/10.8080/<13-digit KR application number>
 * Source: the KIPRIS detail page has a "Copy DOI" button; the DOI resolves
 * (doi.org → doi.or.kr → www.kipris.or.kr) to that page.
 * Checked 2026-11-22: https://doi.org/10.8080/1020187021451 opens application
 * 10-2018-7021451 (publication KR20180099768A), with the tab "Administrative".
 * The KR application number is <2-digit type><yyyy><7 digits>; DOCDB holds the
 * last 11 digits (KR20187021451) and the kind: A = patent (type 10),
 * U = utility model (type 20). A KR PUBLICATION number is a different number
 * and cannot be used. Another DOCDB form gets the search page.
 */
const KR: OfficeRule = {
	label: 'KIPRIS',
	content: 'The KR case: the tab "Administrative" lists the documents of the file (Korean).',
	searchUrl: 'https://www.kipris.or.kr/',
	searchContent: 'Then open the tab "Administrative".',
	deepUrl(member) {
		const application = parseDocdbApplication(member.application);
		const type = application?.kind === 'A' ? '10' : application?.kind === 'U' ? '20' : null;
		return application?.country === 'KR' && type && /^(19|20)\d{9}$/.test(application.digits)
			? `https://doi.org/10.8080/${type}${application.digits}`
			: null;
	},
};

/**
 * CN — CNIPA China Patent Inquiry (CPQuery).
 *
 * No direct link exists: https://cpquery.cponline.cnipa.gov.cn/ sends every
 * visitor to a sign-in page (seen 2026-11-22), and no public URL format for a
 * file was found. Files are there for applications from 2011-02-01
 * (research note, section 4.3).
 */
const CN: OfficeRule = {
	label: 'CNIPA China Patent Inquiry (CPQuery)',
	content: 'The CN file (Chinese).',
	searchUrl: 'https://cpquery.cponline.cnipa.gov.cn/',
	searchContent: 'CNIPA account necessary (Chinese). Global Dossier shows the same file.',
	deepUrl: () => null,
};

/**
 * CA — CIPO Canadian Patents Database.
 *
 * Format: https://brevets-patents.ic.gc.ca/opic-cipo/cpd/eng/patent/<7-digit patent number>/summary.html
 * Source: the Canadian Patents Database (research note, summary table: the
 * database shows the prosecution history documents of open files). A CA
 * publication number IS the patent/application number.
 * Not checked: the site answered HTTP 429 to each automated load.
 */
const CA: OfficeRule = {
	label: 'Canadian Patents Database',
	content: 'The CA case, with the documents of the file (examiner requisitions, replies) as PDF. On "too many requests", wait and try again.',
	searchUrl: 'https://brevets-patents.ic.gc.ca/opic-cipo/cpd/eng/search/number.html',
	searchContent: 'Then open the documents of the file.',
	deepUrl(member) {
		const publication = parsedPublications(member).find((p) => p.country === 'CA' && /^\d{6,7}$/.test(p.digits));
		return publication
			? `https://brevets-patents.ic.gc.ca/opic-cipo/cpd/eng/patent/${publication.digits}/summary.html`
			: null;
	},
};

/**
 * AU — IP Australia patent search.
 *
 * Format: https://ipsearch.ipaustralia.gov.au/patents/<10-digit application number>
 * Checked 2026-11-22: https://ipsearch.ipaustralia.gov.au/patents/2015280069
 * opens the case, with the menu item "Specification / eRegister eDossier".
 * An AU publication number of the yyyy + 6 digits form IS the application
 * number (AU2015280069B2 → 2015280069). Older forms get the search page.
 */
const AU: OfficeRule = {
	label: 'IP Australia patent search',
	content: 'The AU case: "Specification / eRegister eDossier" lists the documents of the file.',
	searchUrl: 'https://ipsearch.ipaustralia.gov.au/patents/',
	searchContent: 'Then open "Specification / eRegister eDossier".',
	deepUrl(member) {
		const publication = parsedPublications(member).find((p) => p.country === 'AU' && /^(19|20)\d{8}$/.test(p.digits));
		return publication ? `https://ipsearch.ipaustralia.gov.au/patents/${publication.digits}` : null;
	},
};

/**
 * GB — UK IPO "Search for intellectual property" (the successor of Ipsum).
 *
 * Format: https://www.search-for-intellectual-property.service.gov.uk/GB<7-digit publication number>
 * Checked 2026-11-22: the old Ipsum address
 * https://www.ipo.gov.uk/p-ipsum/Case/PublicationNumber/GB2500000 redirects
 * to https://www.search-for-intellectual-property.service.gov.uk/GB2500000,
 * which opens the case with the tabs "Documents" and "Examination details".
 */
const GB: OfficeRule = {
	label: 'UK IPO Search for intellectual property',
	content: 'The GB case: the tab "Documents" lists the documents of the file.',
	searchUrl: 'https://www.search-for-intellectual-property.service.gov.uk/',
	searchContent: 'Then open the tab "Documents".',
	deepUrl(member) {
		const publication = parsedPublications(member).find((p) => p.country === 'GB' && /^\d{7}$/.test(p.digits));
		return publication ? `https://www.search-for-intellectual-property.service.gov.uk/GB${publication.digits}` : null;
	},
};

const OFFICE_RULES: Record<string, OfficeRule> = { EP, WO, US, JP, KR, CN, CA, AU, GB };

/** The offices that have a dossier rule. */
export const DOSSIER_OFFICES: readonly string[] = Object.keys(OFFICE_RULES);

/**
 * The dossier link of one family member, or null when its office has no rule
 * (no link is better than a guessed one).
 */
export function dossierLink(member: DossierMember): DossierLink | null {
	const office = officeOf(member);
	const rule = office ? OFFICE_RULES[office] : undefined;
	if (!office || !rule) return null;
	const url = rule.deepUrl(member);
	if (url) return { office, label: rule.label, url, content: rule.content, deepLink: true };
	const number = member.representativePublication ?? member.publications?.[0] ?? null;
	return {
		office,
		label: rule.label,
		url: rule.searchUrl,
		content: `Search page, no direct link${number ? `: search for ${number}` : ''}. ${rule.searchContent}`,
		deepLink: false,
	};
}

/** What a family answer says once per office, so that each member carries only its URL. */
export interface DossierOffice {
	label: string;
	/** What the page of a member's `dossier` URL shows. */
	content: string;
	/** The search page, for a member of this office that has no `dossier`. */
	searchUrl: string;
	/** What the human does on the search page. */
	searchContent: string;
}

/** The per-office part of the rules for the offices given; an office without a rule is left out. */
export function dossierOffices(offices: readonly string[]): Record<string, DossierOffice> {
	const out: Record<string, DossierOffice> = {};
	for (const code of offices) {
		const office = code.toUpperCase();
		const rule = OFFICE_RULES[office];
		if (rule) {
			out[office] = {
				label: rule.label,
				content: rule.content,
				searchUrl: rule.searchUrl,
				searchContent: rule.searchContent,
			};
		}
	}
	return out;
}

/**
 * USPTO Global Dossier — one link for the whole family.
 *
 * Global Dossier shows, from one member, the files of the family at the IP5
 * offices (US, EP, JP, KR, CN) with machine translation, and CA, AU and IL
 * members through WIPO CASE
 * (https://www.uspto.gov/patents/basics/international-protection/global-dossier-initiative).
 * So one link, made from the member whose number format is known, serves
 * every member.
 *
 * Format: https://globaldossier.uspto.gov/result/<type>/<office>/<number>/1
 *   type = publication | patent | application; office = EP, US, …
 * Source: the route table of the site's own public application
 * (https://globaldossier.uspto.gov/, main.*.js: `result/:type/:cc/:qry/:t`);
 * the site opens the same address for "patent family". The last segment is a
 * number the site makes at random; its value has no effect.
 * Not checked: on 2026-11-22 the site sent each visitor to a USPTO.gov
 * sign-in first, so the result page was not seen. `content` tells the human
 * what to do if the link opens the home page.
 *
 * EP first (publication, the digits as they are), then a US grant (`patent`),
 * then a US pre-grant publication (11 digits: DOCDB drops the zero after the
 * year, US2009261648 is US 2009/0261648). No EP or US member: null.
 */
export function globalDossierLink(members: readonly DossierMember[]): DossierLink | null {
	const publications = members.flatMap((member) => parsedPublications(member).slice(0, 1));
	const ep = publications.find((p) => p.country === 'EP' && /^\d{7}$/.test(p.digits));
	const usGrant = publications.find((p) => p.country === 'US' && p.kindLetter === 'B' && /^\d{7,8}$/.test(p.digits));
	const usPublication = publications.find(
		(p) => p.country === 'US' && p.kindLetter === 'A' && /^(19|20)\d{8,9}$/.test(p.digits)
	);
	let path: string;
	let shown: string;
	if (ep) {
		path = `publication/EP/${ep.digits}`;
		shown = `EP publication ${ep.digits}`;
	} else if (usGrant) {
		path = `patent/US/${usGrant.digits}`;
		shown = `US patent ${usGrant.digits}`;
	} else if (usPublication) {
		const digits =
			usPublication.digits.length === 10
				? `${usPublication.digits.slice(0, 4)}0${usPublication.digits.slice(4)}`
				: usPublication.digits;
		path = `publication/US/${digits}`;
		shown = `US publication ${digits}`;
	} else {
		return null;
	}
	return {
		office: 'IP5',
		label: 'USPTO Global Dossier',
		url: `https://globaldossier.uspto.gov/result/${path}/1`,
		content:
			'The files of the whole family at the US, EP, JP, KR and CN offices (and CA, AU, IL where available), ' +
			'each document as PDF, with machine translation into English. Sign-in with a free USPTO.gov account is necessary, and the family can take a minute to load. ' +
			`If the link opens the home page, search there for ${shown}.`,
		deepLink: true,
	};
}

/** The sentence every answer that carries a dossier link also carries. */
export const DOSSIER_NOTE =
	'The dossier links are for a HUMAN to open in a browser: the page of the office that shows the file ' +
	'(office actions, replies). Give the link to the user and do not fetch it: the registers refuse automated access, and ' +
	'FlowLeap does not serve the office action text of offices other than the USPTO. When the user downloads a PDF ' +
	'from that page and gives it to you, read it with the `ocr` tool.';
