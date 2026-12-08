/**
 * The DPMAconnectPlus client for patents and utility models
 * (`DPMAregisterPatService`).
 *
 * Source: "DPMAconnect REST Web Services API", the interface description of
 * the DPMA. Every function sends HTTP Basic authentication. The DPMA sends
 * its failures as XML bodies, so each answer is read before its status
 * decides anything.
 *
 * The base URL is fixed. A host that must reach a different server (a test
 * double) rewrites the URL in `host.fetch`.
 *
 * The lookup by publication number, the streams and the weekly downloads
 * follow the Go client github.com/patent-dev/dpma-connect-plus
 * (`client_patent.go`, `client.go`; MIT licence, Copyright (c) Funktionslust
 * GmbH / patent.dev, read at commit 98bb7f7). The licence text is in
 * THIRD_PARTY_NOTICES.md of this package.
 */
import { type ConnectorContext } from '../context.js';
import type { ConnectorHost, CredentialLookup } from '../host.js';
import { type DpmaDownload, type DpmaExtractPeriod, type DpmaHitList, type DpmaRegisterRecord, type DpmaResult, type DpmaWeeklyProduct } from './types.js';
export declare const DPMA_BASE_URL = "https://dpmaconnect.dpma.de/dpmaws/rest-services";
export type DpmaCredentialLookup = CredentialLookup<'dpma'>;
/** Resolve the DPMA credential for the current call through the host. */
export declare function resolveDpmaCredentials(ctx: ConnectorContext): Promise<DpmaCredentialLookup>;
/**
 * The version of the patent service. The cheapest authenticated call: a host
 * uses it to test a stored credential.
 */
export declare function getDpmaVersion(ctx: ConnectorContext): Promise<DpmaResult<string>>;
/**
 * Run an expert search on patents and utility models.
 * @param query - a query in the expert syntax of DPMAregister, for example `INH=Siemens UND AT>=01.01.2020`.
 * A `limited` list is cut at the hit limit of the account (10000, or 100 for a test access).
 */
export declare function searchDpmaRegister(ctx: ConnectorContext, query: string): Promise<DpmaResult<DpmaHitList>>;
/**
 * Read the register record of one file.
 * @param leadingRegisteredNumber - the key of the file, from the `leadingRegisteredNumber` of a search hit.
 */
export declare function getDpmaRegisterInfo(ctx: ConnectorContext, leadingRegisteredNumber: string): Promise<DpmaResult<DpmaRegisterRecord>>;
/**
 * Read the register record of the file that has this publication number.
 * The client runs one search (`PN=…`). A search can give files that do not
 * have the publication, so the client reads the hits in order, at most 5
 * distinct files, and gives the first record that has the publication in its
 * `publications` or `regionalPublications`. A request with no kind code
 * matches any kind. The file number of a hit (`E247834666`, `CN2019089592`)
 * is fetched as the register gives it.
 * @param publicationNumber - for example `DE102019200907A1`, `EP4780303A1` or `WO2020001234A1`. Spaces do not count.
 */
export declare function getDpmaRegisterInfoByPublicationNumber(ctx: ConnectorContext, publicationNumber: string): Promise<DpmaResult<DpmaRegisterRecord>>;
/**
 * Read the register record of a file number or of a publication number.
 * A file number (`100273629`, `E247834666`) is fetched directly. Any other
 * value goes through `getDpmaRegisterInfoByPublicationNumber`.
 */
export declare function lookupDpmaRegisterRecord(ctx: ConnectorContext, patentNumber: string): Promise<DpmaResult<DpmaRegisterRecord>>;
/**
 * Download a register extract: a ZIP of the register records that changed in
 * one closed period.
 * @param date - the query date `YYYY-MM-DD`. The period ends one day before it. A date in the future is refused by the DPMA.
 */
export declare function getDpmaRegisterExtract(ctx: ConnectorContext, date: string, period: DpmaExtractPeriod): Promise<DpmaResult<Uint8Array>>;
/** `getDpmaRegisterExtract` as a stream, for an extract that should not be held in memory. */
export declare function streamDpmaRegisterExtract(ctx: ConnectorContext, date: string, period: DpmaExtractPeriod): Promise<DpmaResult<DpmaDownload>>;
/**
 * Download one weekly package of the patent service: a ZIP of the documents
 * or data published in one week. The DPMA publishes patents and utility
 * models on Thursdays.
 */
export declare function getDpmaWeeklyDownload(ctx: ConnectorContext, product: DpmaWeeklyProduct, year: number, week: number): Promise<DpmaResult<Uint8Array>>;
/** `getDpmaWeeklyDownload` as a stream. A PDF package can be some gigabytes. */
export declare function streamDpmaWeeklyDownload(ctx: ConnectorContext, product: DpmaWeeklyProduct, year: number, week: number): Promise<DpmaResult<DpmaDownload>>;
/**
 * Download one publication (for example an A1, B4 or U1 document) as the PDF
 * of the DPMA.
 * @param documentId - for example `DE102023000001A1`. Spaces do not count.
 */
export declare function getDpmaPublicationPdf(ctx: ConnectorContext, documentId: string): Promise<DpmaResult<Uint8Array>>;
/**
 * Download one publication as a PDF with a text layer ("recherchierbarer
 * Volltext").
 * @param documentId - for example `DE102023000001A1`. Spaces do not count.
 */
export declare function getDpmaSearchableFullText(ctx: ConnectorContext, documentId: string): Promise<DpmaResult<Uint8Array>>;
/** Bind every DPMA client operation to one {@link ConnectorContext}. */
export declare function createDpmaClient(ctx: ConnectorContext): {
    readonly getVersion: () => Promise<DpmaResult<string>>;
    readonly searchRegister: (query: string) => Promise<DpmaResult<DpmaHitList>>;
    readonly getRegisterInfo: (leadingRegisteredNumber: string) => Promise<DpmaResult<DpmaRegisterRecord>>;
    readonly getRegisterInfoByPublicationNumber: (publicationNumber: string) => Promise<DpmaResult<DpmaRegisterRecord>>;
    readonly lookupRegisterRecord: (patentNumber: string) => Promise<DpmaResult<DpmaRegisterRecord>>;
    readonly getRegisterExtract: (date: string, period: DpmaExtractPeriod) => Promise<DpmaResult<Uint8Array<ArrayBufferLike>>>;
    readonly streamRegisterExtract: (date: string, period: DpmaExtractPeriod) => Promise<DpmaResult<DpmaDownload>>;
    readonly getWeeklyDownload: (product: DpmaWeeklyProduct, year: number, week: number) => Promise<DpmaResult<Uint8Array<ArrayBufferLike>>>;
    readonly streamWeeklyDownload: (product: DpmaWeeklyProduct, year: number, week: number) => Promise<DpmaResult<DpmaDownload>>;
    readonly getPublicationPdf: (documentId: string) => Promise<DpmaResult<Uint8Array<ArrayBufferLike>>>;
    readonly getSearchableFullText: (documentId: string) => Promise<DpmaResult<Uint8Array<ArrayBufferLike>>>;
    readonly resolveDpmaCredentials: () => Promise<DpmaCredentialLookup>;
};
export type DpmaClient = ReturnType<typeof createDpmaClient>;
export interface DpmaConnectors {
    readonly host: ConnectorHost;
    readonly context: ConnectorContext;
    readonly dpma: DpmaClient;
}
/** Build a DPMA-only connector bundle over one host without loading other office clients. */
export declare function createDpmaConnectors(host: ConnectorHost): DpmaConnectors;
//# sourceMappingURL=client.d.ts.map