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
/** WO publication digits → PATENTSCOPE docId, or null for a format this rule does not know. */
export declare function patentscopeDocId(digits: string): string | null;
/** The offices that have a dossier rule. */
export declare const DOSSIER_OFFICES: readonly string[];
/**
 * The dossier link of one family member, or null when its office has no rule
 * (no link is better than a guessed one).
 */
export declare function dossierLink(member: DossierMember): DossierLink | null;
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
export declare function dossierOffices(offices: readonly string[]): Record<string, DossierOffice>;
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
export declare function globalDossierLink(members: readonly DossierMember[]): DossierLink | null;
/** The sentence every answer that carries a dossier link also carries. */
export declare const DOSSIER_NOTE: string;
//# sourceMappingURL=dossier-links.d.ts.map