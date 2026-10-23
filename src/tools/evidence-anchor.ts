/*---------------------------------------------------------------------------------------------
 *  Evidence anchors (slice S5 D0.2).
 *
 *  A report writer validates every quoted passage against the session's
 *  recorded retrievals, each recorded under an anchor: the stable identity of
 *  one publication section or one claim. The model can only cite anchors it
 *  has seen, so the tools that return passages print them in their results.
 *
 *  `evidenceAnchor` is a verbatim copy of the IDE's function, so both products
 *  produce the same string for the same passage:
 *    flowleap-agent-v2 extensions/copilot/src/extension/patentai/vscode-node/patentExecutionLedger.ts
 *    (`evidenceAnchor`, introduced in 13bdc8c06f2 (#313), read at 33efdf7ebee).
 *  The `[source anchor: …]` label is the one `getPatentDetailsTool.ts` prints
 *  beside each passage in the same repository, at the same commit.
 *  Change the IDE first, then this file, never one alone.
 *--------------------------------------------------------------------------------------------*/

import type { DocumentReference } from './document-reference.js';

/** Stable section/claim identity; never infer a claim or paragraph number from prose. */
export function evidenceAnchor(reference: DocumentReference, language?: string): string {
	return [reference.publicationNumber, reference.section, reference.claimNumber, language].filter(Boolean).join(':');
}

/** The label the IDE prints beside a passage, for a host that renders a result as text. */
export function evidenceAnchorLabel(anchor: string): string {
	return `[source anchor: ${anchor}]`;
}

/**
 * One recorded passage: what a host's ledger stores under the anchor. Mirrors
 * the IDE's `PatentEvidenceSource` without its constant fields (`review`,
 * `completeness`), which the recorder adds. `text` is absent on a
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
export function evidenceSource(
	reference: DocumentReference,
	text: string | undefined,
	language?: string,
	retrieval: EvidenceSource['retrieval'] = 'returned'
): EvidenceSource {
	return {
		anchor: evidenceAnchor(reference, language),
		reference,
		...(language ? { language } : {}),
		...(text !== undefined ? { text } : {}),
		retrieval,
	};
}
