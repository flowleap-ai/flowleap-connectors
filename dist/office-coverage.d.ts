/** A full-text section the router serves. */
export type TextSection = 'claims' | 'description';
/**
 * A text source, named as `server_info` names its providers. `bigquery` is the
 * id of FlowLeap's own US full-text service in this table. Since ADR 0026 the
 * backend reads that service from the publication index; the id did not change
 * (a served value, ADR 0014), and `server_info` names the source a server
 * really reads (`officeCoverageBlock`).
 */
export type TextSource = 'epo_ops' | 'bigquery';
/** One office that a section is served for, and the source that serves it. */
export interface OfficeTextSource {
    office: string;
    source: TextSource;
}
/** Per section, the offices with text and the source per office. */
export declare const TEXT_OFFICE_COVERAGE: Readonly<Record<TextSection, readonly OfficeTextSource[]>>;
/** The eight named offices that have bibliographic, family and legal-event depth, and no text. */
export declare const OFFICES_WITHOUT_TEXT_SOURCE: readonly string[];
/** The offices one source serves text for, in table order, each office once. */
export declare function textOfficesOf(source: TextSource): ReadonlySet<string>;
/** Every office with a text source for at least one section, in table order, each office once. */
export declare function servedTextOffices(): readonly string[];
/** The source that serves one section for one office, or null when the table has none. */
export declare function textSourceFor(section: TextSection, office: string): TextSource | null;
/**
 * The human label of a source, as the served sentences name it. A product term, never
 * a vendor or an implementation name: the model and the attorney read the label.
 */
export declare function textSourceLabel(source: TextSource): string;
/** The tool that reads one text section — the same name in every host (ADR 0019 decision 5). */
export declare const TEXT_SECTION_TOOL: Readonly<Record<TextSection, 'get_claims' | 'get_description'>>;
/**
 * Who runs each text source. An office's own API runs on any host that holds the key
 * (on a self-hosted harness, the firm's). FlowLeap's own service runs on the backend
 * only, and is paid (ADR 0019 decision 3: US full text from BigQuery stays behind the
 * backend).
 */
export declare const TEXT_SOURCE_OWNER: Readonly<Record<TextSource, 'office' | 'flowleap'>>;
/** How a harness MCP row names the backend's tools (ADR 0019 decision 5, `mcp__flowleap__patstat_query`). */
export declare const FLOWLEAP_MCP_TOOL_PREFIX = "mcp__flowleap__";
/** The paid route a host without a section's source names: the backend's tool, over the FlowLeap MCP row. */
export interface PaidTextRoute {
    /** The backend's tool of the same name as this host's (the one with the source). */
    tool: 'get_claims' | 'get_description';
    /** That tool as the harness MCP row names it. */
    mcpTool: string;
    source: TextSource;
    docId: string;
}
/**
 * The paid route for one section of one office when THIS host has no source for it:
 * the backend's tool of the same name, reached over the FlowLeap MCP row. Null when
 * the table has no source for the office, or when its source is an office API (then
 * the host lacks a key, not a service, and there is no paid route to name).
 */
export declare function paidTextRoute(section: TextSection, office: string, docId: string): PaidTextRoute | null;
/** "EP, WO and US" (or "EP, WO or US") for a list of offices. */
export declare function officeList(offices: readonly string[], conjunction?: 'and' | 'or'): string;
/**
 * The short office-coverage sentences of one section, for a tool's short
 * description: "EP and WO claims come from EPO OPS. US claims come from
 * FlowLeap US full text (paid). The answer for every other office is FULLTEXT_UNAVAILABLE."
 */
export declare function shortCoverageSentences(section: TextSection): string;
/**
 * The family-member workaround: per office, the share (percent) of A filings
 * 2015 to 2024 whose family has a member with served text, and the two limits.
 * The limits read the served offices and the unserved section from the table.
 */
export declare const FAMILY_MEMBER_WORKAROUND: {
    readonly tool: "get_family";
    readonly dataEdition: "PATSTAT 2026 Spring";
    readonly filingYears: "2015 to 2024";
    readonly shares: Readonly<Record<string, number>>;
    readonly limits: readonly string[];
};
/**
 * The office-coverage sentences of the text tools. The statements every
 * served text about claims or description starts with, one fact per sentence.
 */
export declare function officeCoverageSentence(): string;
/** The two limits of the workaround as short sentences, for the `workaround.note` field. */
export declare function familyMemberWorkaroundNote(): string;
/** The workaround paragraph: the tool, the two limits, and the measured share per office. */
export declare function familyMemberWorkaroundParagraph(): string;
/**
 * What a host's US claims source is, when it is the publication index (ADR 0026):
 * its edition (`asOf`) and the publication date its US claims are covered through.
 * The dates are absent when the host cannot read them now.
 */
export interface UsClaimsSourceInfo {
    source: 'publication_index';
    asOf?: string;
    coveredThrough?: string;
}
/**
 * One row of the `server_info` office-coverage block. A FlowLeap US full-text row
 * says whether the server has it configured, and names the source that serves it
 * on this server: `publication_index` with `asOf` and `coveredThrough`, or
 * `bigquery` (the fallback while no index is configured, and the id on a server
 * with neither).
 */
export interface OfficeCoverageRow {
    office: string;
    source: TextSource | UsClaimsSourceInfo['source'];
    configured?: boolean;
    asOf?: string;
    coveredThrough?: string;
}
/** The `officeCoverage` block `server_info` serves (additive, ADR 0014). */
export interface OfficeCoverageBlock {
    get_claims: OfficeCoverageRow[];
    get_description: OfficeCoverageRow[];
    noTextSource: string[];
    workaround: {
        tool: typeof FAMILY_MEMBER_WORKAROUND.tool;
        shares: Record<string, number>;
        dataEdition: typeof FAMILY_MEMBER_WORKAROUND.dataEdition;
    };
}
/**
 * The office coverage of the text tools as data, for `server_info`. It is a
 * configured-capability statement: a FlowLeap US full-text row carries
 * `configured` from the US full-text flag (`bigqueryConfigured`: any US claims
 * source). With `usClaims` (the server reads US claims from the publication
 * index) the row names that source and its two dates; without it the row is
 * the BigQuery one, which is the truth for a server on the fallback. An EPO
 * OPS row carries no flag, because a forwarded or stored Patent-Data Key
 * serves EP and WO text whether or not the server has House keys.
 */
export declare function officeCoverageBlock(flags: {
    bigqueryConfigured: boolean;
    usClaims?: UsClaimsSourceInfo;
}): OfficeCoverageBlock;
//# sourceMappingURL=office-coverage.d.ts.map