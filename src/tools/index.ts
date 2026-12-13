/*---------------------------------------------------------------------------------------------
 *  The tools of the package (ADR 0019 C2a): the contract, the office tool
 *  definitions, and the pieces a host's own tools build on.
 *--------------------------------------------------------------------------------------------*/

export type {
	ToolDefinition,
	ToolContext,
	ToolCaller,
	ToolAccess,
	ToolAnnotations,
	JsonSchema,
} from './definition.js';
export { toolInputJsonSchema } from './definition.js';
export { lenientBoolean, lenientNumber, booleanFromText, numberFromText } from './lenient-input.js';
export { officeTools, patentNumberInput, usApplicationNumberInput, type OfficeToolOptions } from './office-tools.js';
export {
	OFFICE_HELP_PROVIDERS,
	OFFICE_CONNECTOR_HELP,
	connectorHelp,
	type OfficeHelpProvider,
	type ConnectorHelpEntry,
} from './connector-help.js';
export { ocrTool } from './ocr-tool.js';
export {
	dpmaTools,
	DPMA_CONNECTOR_HELP,
	DPMA_SEARCH_DEFAULT_LIMIT,
	DPMA_EVENTS_DEFAULT_LIMIT,
	type DpmaToolContext,
	type DpmaToolDefinition,
} from './dpma-tools.js';
export { familyAnswer, legalStatusPage, type FamilyAnswerOptions } from './answer-size.js';
export {
	EXAMINER_BASELINE_SHAPE_VERSION,
	type Baseline,
	type CitedDocument,
	type Gap,
} from './examiner-baseline.js';
export {
	FIGURE_BUDGET_CHARS,
	MAX_FIGURE_PAGES,
	type FigureMetadataResponse,
	type GetPatentImageInput,
} from './patent-image.js';
export {
	ToolError,
	tool,
	titleFromToolName,
	flexibleId,
	unwrapRead,
	unwrapOdp,
	unwrapCachedOdp,
	cachedOdpRead,
	ODP_SEARCH_TTL,
	ODP_LOOKUP_TTL,
	ODP_DOCUMENT_TEXT_TTL,
	type OdpResult,
} from './shared.js';
export {
	patentDocumentReference,
	withDocumentReference,
	withCitationDocumentReference,
	type DocumentReference,
} from './document-reference.js';
export { evidenceAnchor, evidenceAnchorLabel, evidenceSource, type EvidenceSource, withEvidenceAnchor } from './evidence-anchor.js';
export { detectPatentProvider, normalizePatentNumber, type DetectedPatentProvider } from './provider.js';
export {
	withExtendedFamilyCoverage,
	attachCoverage,
	attachRepresentatives,
	type MissingPublication,
	type ExtendedFamilyCoverage,
	type EquivalentsFamilyWithCoverage,
} from './family-coverage.js';
export {
	searchPatentsInput,
	searchPatentsIndexInput,
	searchPatentsHandler,
	SEARCH_PATENTS_DESCRIPTION,
	SEARCH_PATENTS_INDEX_DESCRIPTION,
	type SearchPatentsInput,
} from './search-parity.js';
export {
	PUBLICATION_INDEX_ATTRIBUTION,
	PUBLICATION_INDEX_SOURCE,
	publicationIndexAttribution,
	toPublicationIndexQuery,
} from './publication-index-search.js';
