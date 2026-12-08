/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/
import { parsePublicationNumber } from '../patent-number.js';
export function patentDocumentReference(number, section = 'bibliography', country) {
    const parsed = parsePublicationNumber(number)
        ?? (country && /^[A-Z]{2}$/i.test(country) ? parsePublicationNumber(`${country}${number}`) : null);
    return parsed ? { publicationNumber: `${parsed.country}${parsed.serial}${parsed.kind}`, section } : null;
}
/** Enrich after cache reads so old cached records also receive the additive reference field. */
export function withDocumentReference(document, section = 'bibliography') {
    return { ...document, documentReference: patentDocumentReference(document.docId, section) };
}
/** Links the cited publication, never the citing application or non-patent literature. */
export function withCitationDocumentReference(citation) {
    return { ...citation, documentReference: citation.isNPL ? null : patentDocumentReference(citation.citedDocument, 'bibliography', citation.country) };
}
//# sourceMappingURL=document-reference.js.map