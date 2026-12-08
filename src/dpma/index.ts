export type {
	ConnectorHost,
	ConnectorCache,
	ConnectorLogger,
	ConnectorEvent,
	ConnectorProvider,
	ConnectorCredentialMap,
	CredentialLookup,
	DpmaCredentials,
} from '../host.js';
export { createContext, type ConnectorContext, type ConnectorState } from '../context.js';
export { ErrorCodes, type ErrorCode } from '../contract/error-codes.js';
export { ClientGoneError } from '../errors.js';

export {
	DPMA_BASE_URL,
	createDpmaClient,
	createDpmaConnectors,
	resolveDpmaCredentials,
	getDpmaVersion,
	searchDpmaRegister,
	getDpmaRegisterInfo,
	getDpmaRegisterInfoByPublicationNumber,
	lookupDpmaRegisterRecord,
	getDpmaRegisterExtract,
	streamDpmaRegisterExtract,
	getDpmaWeeklyDownload,
	streamDpmaWeeklyDownload,
	getDpmaPublicationPdf,
	getDpmaSearchableFullText,
	type DpmaClient,
	type DpmaConnectors,
	type DpmaCredentialLookup,
} from './client.js';
export * from './types.js';
export { parseDpmaFailure, parseDpmaHitList, parseDpmaRegisterRecord } from './wire.js';
export {
	classifyDpmaRegisteredNumber,
	dpmaPublicationNumbersMatch,
	isDpmaRegisteredNumber,
	normalizeDpmaPublicationDocNumber,
	parseDpmaPublicationNumber,
	type DpmaPublicationNumber,
} from './numbers.js';
export { formatDpmaPublicationWeek, isDpmaExtractPeriod, parseDpmaPublicationWeek } from './period.js';
export {
	DPMA_BOOLEAN_OPERATORS,
	DPMA_COMPARISON_OPERATORS,
	DPMA_PATENT_FIELDS,
	dpmaPatentField,
	isDpmaQueryOperator,
	parseDpmaPatentQuery,
	validateDpmaPatentQuery,
	type DpmaFieldInput,
	type DpmaParsedQuery,
	type DpmaQueryField,
	type DpmaQueryToken,
	type DpmaQueryTokenType,
} from './query.js';

export {
	dpmaTools,
	DPMA_SEARCH_DEFAULT_LIMIT,
	DPMA_EVENTS_DEFAULT_LIMIT,
	type DpmaToolContext,
	type DpmaToolDefinition,
} from '../tools/dpma-tools.js';
export { ToolError } from '../tools/shared.js';
export {
	toolInputJsonSchema,
	type ToolDefinition,
	type ToolContext,
	type ToolCaller,
	type ToolAccess,
	type ToolAnnotations,
	type JsonSchema,
} from '../tools/definition.js';
