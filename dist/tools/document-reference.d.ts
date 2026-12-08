/** Navigation into retrieved patent data. Clients choose how to display it; this is not a snapshot. */
export interface DocumentReference {
    publicationNumber: string;
    section: 'bibliography' | 'abstract' | 'claims' | 'description';
    claimNumber?: string;
}
export declare function patentDocumentReference(number: string, section?: DocumentReference['section'], country?: string): DocumentReference | null;
/** Enrich after cache reads so old cached records also receive the additive reference field. */
export declare function withDocumentReference<T extends {
    docId: string;
}>(document: T, section?: DocumentReference['section']): T & {
    documentReference: DocumentReference | null;
};
/** Links the cited publication, never the citing application or non-patent literature. */
export declare function withCitationDocumentReference<T extends {
    citedDocument: string;
    country: string;
    isNPL: boolean;
}>(citation: T): T & {
    documentReference: DocumentReference | null;
};
//# sourceMappingURL=document-reference.d.ts.map