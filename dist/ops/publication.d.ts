/** Publication reads preserve kind; application/family lookups may still use cleanDocumentId. */
export declare function publicationLookup(raw: string): {
    docId: string;
    path: string;
    kind: string;
};
/** Select and verify a provider publication, never relabel a different kind as the requested one. */
export declare function selectPublication(data: any, requested: string, fulltext?: boolean): any;
//# sourceMappingURL=publication.d.ts.map