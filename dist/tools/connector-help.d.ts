export declare const OFFICE_HELP_PROVIDERS: readonly ["epo_ops", "uspto", "epo_register", "openalex", "academic", "ocr", "index"];
export type OfficeHelpProvider = (typeof OFFICE_HELP_PROVIDERS)[number];
export interface ConnectorHelpEntry {
    readonly provider: OfficeHelpProvider;
    readonly language: string;
    readonly summary: string;
    readonly relations?: Readonly<Record<string, string>>;
    readonly fields: Readonly<Record<string, string>>;
    readonly rules: readonly string[];
    readonly limits: readonly string[];
    readonly examples: readonly string[];
}
export declare const OFFICE_CONNECTOR_HELP: Readonly<Record<OfficeHelpProvider, ConnectorHelpEntry>>;
/** Returns the self-describing syntax and limits for one office connector provider. */
export declare function connectorHelp(provider: OfficeHelpProvider): ConnectorHelpEntry;
//# sourceMappingURL=connector-help.d.ts.map