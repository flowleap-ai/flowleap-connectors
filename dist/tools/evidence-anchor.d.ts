import type { DocumentReference } from './document-reference.js';
/** Stable section/claim identity; never infer a claim or paragraph number from prose. */
export declare function evidenceAnchor(reference: DocumentReference, language?: string): string;
/** The label the IDE prints beside a passage, for a host that renders a result as text. */
export declare function evidenceAnchorLabel(anchor: string): string;
/**
 * Add the evidence anchor of a document's reference beside it, when it has
 * one: the identity a report cites the section (or the claim) under. The
 * language is the one the read returned, which is what the IDE passes.
 */
export declare function withEvidenceAnchor<T extends {
    documentReference: DocumentReference | null;
}>(document: T, language?: string): T & {
    anchor?: string;
};
/**
 * One recorded passage: what a HOST's ledger stores under the anchor, built
 * by the host from a result's own text (a tool result does not carry it).
 * Mirrors the IDE's `PatentEvidenceSource` without its constant fields
 * (`review`, `completeness`), which the recorder adds. `text` is absent on a
 * bibliography source whose publication has no abstract, as in the IDE.
 */
export interface EvidenceSource {
    anchor: string;
    reference: DocumentReference;
    language?: string;
    /** The exact returned text; a quotation is checked against it verbatim. */
    text?: string;
    /** `unsegmented`: the claims section whose claim numbers could not be established. */
    retrieval: 'returned' | 'unsegmented';
}
/** Build one source; the anchor is derived from the reference and the language, never passed in. */
export declare function evidenceSource(reference: DocumentReference, text: string | undefined, language?: string, retrieval?: EvidenceSource['retrieval']): EvidenceSource;
//# sourceMappingURL=evidence-anchor.d.ts.map