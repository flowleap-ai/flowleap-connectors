/**
 * DPMAconnectPlus (the REST interface of the German Patent and Trade Mark
 * Office to DPMAregister): the result types of the patent and utility model
 * service. The data is public register data. The service gives no letters and
 * no non-public files. A register record names the next fee and its due date
 * (`dueDate`, `dueDateFee`); it does not name other time limits.
 *
 * Parts of these types follow the Go client github.com/patent-dev/dpma-connect-plus
 * (MIT licence, Copyright (c) Funktionslust GmbH / patent.dev, read at commit
 * 98bb7f7). The licence text is in THIRD_PARTY_NOTICES.md of this package.
 */
/** Why a DPMA call gave no data. */
export type DpmaFailureKind = 
/** No DPMA credential on this host. No request was sent. */
'not_configured'
/** The host holds a credential but refuses it to this caller. No request was sent. */
 | 'keys_required'
/**
 * The input cannot be a DPMA value (a file number, a date, a period). With no
 * `status`, the client refused it and sent no request. With a `status`, the
 * DPMA refused it ("invalid input value").
 */
 | 'bad_input'
/** The DPMA refused the user name and password. */
 | 'auth'
/** The DPMA refused the expert query. `message` is the text of the DPMA. */
 | 'query'
/** The DPMA has no data for this request (a file that does not exist, a period with no extract). */
 | 'not_available'
/** The DPMA answered with an HTTP failure or did not answer. */
 | 'upstream'
/**
 * The DPMA refused the call because there were too many calls (HTTP 429).
 * Wait and try again: `retryAfterSeconds` says how long, when the DPMA says it.
 */
 | 'rate_limited'
/** The answer does not have the fields of the DPMA schema. */
 | 'malformed';
export interface DpmaFailure {
    readonly kind: DpmaFailureKind;
    readonly message: string;
    /** The HTTP status of the DPMA answer, when there was one. */
    readonly status?: number;
    /** For a 429 (`rate_limited`) or a 503: the seconds to wait, from the `Retry-After` header. Absent when the DPMA names no wait. */
    readonly retryAfterSeconds?: number;
}
export type DpmaResult<T> = {
    readonly ok: true;
    readonly data: T;
} | {
    readonly ok: false;
    readonly error: DpmaFailure;
};
/** One hit of an expert search (`PatentHitList`). */
export interface DpmaHit {
    /** The key of the file for `getRegisterInfo` (`leading-registered-number`). */
    readonly leadingRegisteredNumber: string;
    /** The file number as the DPMA prints it, for example `G 82 33 714.4`. */
    readonly registeredNumber: string;
    /** The type of right as the DPMA writes it, for example `Patent` or `Utility model`. */
    readonly type: string;
    /** The legal status as the DPMA writes it, for example `Not pending/lapsed`. */
    readonly legalStatus: string;
    readonly title: string;
    readonly applicationDate?: string;
    readonly publicationDate?: string;
    readonly registrationDate?: string;
    /** Each applicant as one line: name, town, country. */
    readonly applicants: readonly string[];
    readonly inventors: readonly string[];
    /** The representative as one line. Absent when the register names none. */
    readonly agent?: string;
    /** The main IPC class as the hit list writes it, for example `B60K 1/00`. */
    readonly mainClassification?: DpmaHitClassification;
    readonly furtherClassifications: readonly DpmaHitClassification[];
    /** What the form of `leadingRegisteredNumber` says about the file. Absent for a form that is not known. */
    readonly numberClass?: DpmaRegisteredNumberClass;
}
/** One IPC class of a hit, with the IPC edition. */
export interface DpmaHitClassification {
    readonly symbol: string;
    readonly edition?: string;
}
/**
 * The number system of a leading file number of DPMAregister:
 * `DE` a German file (`100273602`), `DD` a patent of the former GDR
 * (`DD136869`), `EP` a European file (`E247834666`), `PCT` a PCT application
 * (`CN2019089592`).
 */
export type DpmaNumberSystem = 'DE' | 'DD' | 'EP' | 'PCT';
export interface DpmaRegisteredNumberClass {
    readonly system: DpmaNumberSystem;
    /** The country code that the register uses for such a file: `DE`, `DD`, `EP`, or `WO` for a PCT application. */
    readonly country: string;
    /** The PCT receiving office, for example `CN`. Only for `PCT`. */
    readonly receivingOffice?: string;
}
/** One counter of a hit list, as the DPMA sends it. */
export interface DpmaHitCounter {
    /** The text: a number, or on a cut list the notice of the DPMA. */
    readonly text: string;
    /** The `maxHitsReched` attribute (the spelling of the DPMA). */
    readonly maxHitsReached: boolean;
}
/** The answer of an expert search. */
export interface DpmaHitList {
    /** The `HitCount` attribute. With `limited`, it is not the number of `hits`. */
    readonly hitCount: number;
    /** True when the DPMA cut the list at the hit limit of the account. Narrow the query. */
    readonly limited: boolean;
    readonly hits: readonly DpmaHit[];
    /** `Counter/DocumentHits` as a number. Absent on a cut list, where the DPMA writes a notice. */
    readonly documentHits?: number;
    /** `Counter/DatabaseHits`: the number of hits in the whole register. */
    readonly databaseHits?: number;
    readonly documentHitsCounter?: DpmaHitCounter;
    readonly databaseHitsCounter?: DpmaHitCounter;
    /** The `Message_DE` and `Message_EN` attributes, for example the notice of a cut list. */
    readonly messageDe?: string;
    readonly messageEn?: string;
}
/** One name with its address, as the register gives it. */
export interface DpmaParty {
    /** The full line: name, town, country. */
    readonly text: string;
    readonly name?: string;
    /** `address-1`: the town, often with its postcode. */
    readonly address?: string;
    readonly country?: string;
    /** The `sequence` attribute. */
    readonly sequence?: string;
    /** The `app-type` attribute of an applicant, for example `applicant`. */
    readonly appType?: string;
}
/**
 * One document reference: an application, an EP or WO publication or filing,
 * or a file of a related-documents relation. The register leaves out the
 * fields it does not have: a regional filing has only a country and a date.
 */
export interface DpmaDocumentRef {
    readonly country?: string;
    readonly number?: string;
    readonly date?: string;
    readonly kind?: string;
}
/** One `designation-pct/regional` entry: a region (for example `EP`) and the states designated in it. */
export interface DpmaDesignatedRegion {
    readonly region: string;
    readonly states: readonly string[];
}
/** One `classification-ipcr` entry. */
export interface DpmaClassification {
    readonly sequence?: string;
    /** `text`, for example `H04L0005000000`. */
    readonly symbol: string;
    readonly versionIndicator?: string;
    readonly symbolPosition?: string;
}
/**
 * One `references-cited` entry. A patent citation (`patcit`) has the cited
 * document in `docNumber` (the register writes the whole publication, for
 * example `DE000010151502A1`). A non-patent citation (`nplcit`) has `text`.
 */
export interface DpmaCitation {
    readonly sequence?: string;
    readonly nonPatent: boolean;
    readonly country?: string;
    readonly docNumber?: string;
    readonly kind?: string;
    readonly date?: string;
    readonly text?: string;
    /** The `relevance-ind` values, for example `X`, `Y`, `A`. */
    readonly relevance: readonly string[];
}
/** The kinds of a `related-documents` relation, in the order of the schema. */
export declare const DPMA_RELATION_TYPES: readonly ["utility-model-basis", "division", "addition"];
export type DpmaRelationType = (typeof DPMA_RELATION_TYPES)[number];
/**
 * One `related-documents` relation: a utility model branched off a patent
 * application, a division, or an addition. The file of the record is on one
 * of the two sides.
 */
export interface DpmaRelation {
    readonly type: DpmaRelationType;
    readonly parents: readonly DpmaDocumentRef[];
    readonly children: readonly DpmaDocumentRef[];
}
/** An IPC class of an event. */
export interface DpmaIpcClass {
    readonly symbol: string;
    readonly version?: string;
}
/** The `publication-info` of an event: where the Patentblatt published it. */
export interface DpmaEventPublication {
    readonly issueNumber?: string;
    readonly year?: string;
    readonly date?: string;
    /** `publication-type`, for example `kleinteile-publikation`. */
    readonly type?: string;
    /** `part`, for example `teil-2`. */
    readonly part?: string;
}
/** One procedural event of a file. */
export interface DpmaRegisterEvent {
    /** `type-of-procedure`, for example `vorverfahren` or `publikationen`. */
    readonly procedure: string;
    /** `procedural-status`: the code of the DPMA, for example `R200`. */
    readonly status: string;
    /** ISO date `YYYY-MM-DD`. Optional in the DPMA schema (`minOccurs="0"`). */
    readonly date?: string;
    /** The date of the publication in the Patentblatt, when the event has one. */
    readonly publicationDate?: string;
    /** The published documents of the event, for example `DE000010027360A1`. */
    readonly publishedDocuments: readonly string[];
    readonly publication?: DpmaEventPublication;
    readonly lastRegisterUpdate?: string;
    readonly ipcMainClass?: DpmaIpcClass;
    readonly previousIpcMainClass?: DpmaIpcClass;
    readonly ipcSecondaryClasses?: readonly DpmaIpcClass[];
    readonly previousIpcSecondaryClasses?: readonly DpmaIpcClass[];
    readonly applicants?: readonly string[];
    readonly applicantParties?: readonly DpmaParty[];
    readonly previousApplicants?: readonly string[];
    readonly previousApplicantParties?: readonly DpmaParty[];
    readonly inventors?: readonly string[];
    readonly inventorParties?: readonly DpmaParty[];
    readonly previousInventors?: readonly string[];
    readonly previousInventorParties?: readonly DpmaParty[];
    readonly representative?: string;
    readonly representativeParties?: readonly DpmaParty[];
    readonly representativeType?: string;
    readonly previousRepresentative?: string;
    readonly previousRepresentativeParties?: readonly DpmaParty[];
    readonly previousRepresentativeType?: string;
    readonly dateOfCapture?: string;
    readonly thirdPartyRequest?: string;
    readonly bpatgFileNumber?: string;
    readonly suspendedUntil?: string;
    readonly information?: string;
    readonly dateOfReceipt?: string;
    readonly basicPatentFileNumber?: string;
}
/** One register record (`getRegisterInfo`), in the DPMA extension of WIPO ST.36. */
export interface DpmaRegisterRecord {
    /** The `schema-version` attribute of the record. */
    readonly schemaVersion?: string;
    /** The file number, for example `10027360.2`: the number of the first application reference. */
    readonly applicationNumber: string;
    readonly applicationDate?: string;
    /**
     * Every application reference in document order. The first is the file of
     * the record: DE for a national file or a validated EP, EP for a pending EP
     * application, WO for a PCT application before the DE phase.
     */
    readonly applicationReferences: readonly DpmaDocumentRef[];
    readonly publications: readonly {
        readonly sequence?: string;
        readonly country: string;
        readonly number: string;
        readonly kind?: string;
        readonly date?: string;
    }[];
    /** `pct-or-regional-publishing-data`: the EP and WO publications. */
    readonly regionalPublications: readonly DpmaDocumentRef[];
    /** `pct-or-regional-filing-data`: the EP and WO filings. */
    readonly regionalFilings: readonly DpmaDocumentRef[];
    readonly designatedRegions: readonly DpmaDesignatedRegion[];
    readonly title?: string;
    /** The `lang` attribute of the title, for example `DE`. */
    readonly titleLanguage?: string;
    /** `type-of-ip-right`, for example `patent`. */
    readonly ipRightType?: string;
    /** `status`, for example `anhaengig-in-kraft` or `nicht-anhaengig-erloschen`. */
    readonly status?: string;
    readonly applicants: readonly DpmaParty[];
    readonly inventors: readonly DpmaParty[];
    /** The representatives. */
    readonly agents: readonly DpmaParty[];
    /** `parties/correspondence-address`. */
    readonly correspondence?: DpmaParty;
    /** `agent-type`, for example `vertreter`. */
    readonly agentType?: string;
    readonly priorities: readonly {
        readonly sequence?: string;
        readonly country: string;
        readonly date?: string;
        readonly number?: string;
    }[];
    /** The IPC symbols of `classifications`. */
    readonly ipc: readonly string[];
    readonly classifications: readonly DpmaClassification[];
    /** `national-filing-data`: the filing date in Germany. */
    readonly nationalFilingDate?: string;
    readonly firstPublicationDate?: string;
    /** `date-of-publication-of-grant`. */
    readonly grantPublicationDate?: string;
    /** `date-pct-national-phase-entry-pat`. */
    readonly pctNationalPhaseEntryDate?: string;
    /**
     * `due-date`: the due date of the next fee, for example `2027-09-30`. The
     * register gives it as data. It is not a time limit that FlowLeap computed.
     */
    readonly dueDate?: string;
    /** `due-date-fee`: the fee that `dueDate` is for, as sent, for example `pat-zer-jahr-12` (the 12th annual fee). */
    readonly dueDateFee?: string;
    /** `language-of-publication-ep`, as sent, for example `EN - Englisch`. */
    readonly publicationLanguageEp?: string;
    /** `language-of-publication-wo`, as sent. */
    readonly publicationLanguageWo?: string;
    /** The date of the last change of the register record. */
    readonly lastRegisterUpdate?: string;
    readonly abstract?: string;
    readonly events: readonly DpmaRegisterEvent[];
    /** `references-cited`: each citation entry, patcit before nplcit in each `citation` element. */
    readonly citations: readonly DpmaCitation[];
    /** The `hash` attribute of `references-cited`. */
    readonly referencesCitedHash?: string;
    readonly relatedDocuments: readonly DpmaRelation[];
}
/** The period of a register extract. */
export declare const DPMA_EXTRACT_PERIODS: readonly ["daily", "weekly", "monthly", "yearly"];
export type DpmaExtractPeriod = (typeof DPMA_EXTRACT_PERIODS)[number];
/**
 * The weekly downloads of the patent service, each a ZIP of one publication
 * week. The value is the path of the DPMA. Source: the OpenAPI document of the
 * Go client github.com/patent-dev/dpma-connect-plus.
 */
export declare const DPMA_WEEKLY_PRODUCTS: {
    /** Disclosure documents (A) as full text, ST.36 XML: `pat_vt_a_st36_<YYYYWW>.zip`. */
    readonly disclosureDocumentsXml: "getOffenlegungsschriften_Volltext_XML";
    /** Patent specifications (B, C) as full text, ST.36 XML: `pat_vt_c_st36_<YYYYWW>.zip`. */
    readonly patentSpecificationsXml: "getPatentschriften_Volltext_XML";
    /** Utility models (U) as full text, ST.36 XML: `gbm_vt_u_st36_<YYYYWW>.zip`. */
    readonly utilityModelsXml: "getGebrauchsmuster_Volltext_XML";
    /** European patent specifications (T1 to T5, T8, T9) as full text, ST.36 XML: `pat_vt_t_st36_<YYYYWW>.zip`. */
    readonly europeanPatentSpecificationsXml: "getEuropaeischePatentschriften_Volltext_XML";
    /** Bibliographic data with legal and procedural status, XML: `pat_pu_xml_<YYYYWW>.zip`. */
    readonly publicationDataXml: "getPublikationsdaten_XML";
    /** Applicant citations, XML: `pat_cit_<YYYYWW>.zip`. */
    readonly applicantCitationsXml: "getAnmelderzitate_XML";
    /** Disclosure documents (A) as PDF: `pat_vt_a_pdf_<YYYYWW>.zip`. */
    readonly disclosureDocumentsPdf: "getOffenlegungsschriften_Komplett_PDF";
    /** Patent specifications (B, C) as PDF: `pat_vt_c_pdf_<YYYYWW>.zip`. */
    readonly patentSpecificationsPdf: "getPatentschriften_Komplett_PDF";
    /** European patent specifications (T1 to T5, T8, T9) as PDF: `pat_vt_t_pdf_<YYYYWW>.zip`. */
    readonly europeanPatentSpecificationsPdf: "getEuropaeischePatentschriften_Komplett_PDF";
    /** Utility models (U) as PDF: `gbm_vt_u_pdf_<YYYYWW>.zip`. */
    readonly utilityModelsPdf: "getGebrauchsmuster_Komplett_PDF";
};
export type DpmaWeeklyProduct = keyof typeof DPMA_WEEKLY_PRODUCTS;
/**
 * A download as a stream. The client checked the start of the body (a ZIP or
 * a PDF, not a failure answer in XML). The caller reads `stream` to its end or
 * cancels it. The time limit of the client stops at the HTTP headers: a slow
 * body is the caller's to stop.
 */
export interface DpmaDownload {
    readonly stream: ReadableStream<Uint8Array>;
    readonly contentType?: string;
    /** The `Content-Length` header, when the DPMA sent one. */
    readonly contentLength?: number;
    /** The file name of the `Content-Disposition` header, when the DPMA sent one. */
    readonly fileName?: string;
}
//# sourceMappingURL=types.d.ts.map