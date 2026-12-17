/**
 * The INPI subpath (`@flowleap/connectors/inpi`): the client of the French
 * patent office's API PI (Brevets). It loads neither the OCR nor pdfium.
 */
export type { ConnectorHost, ConnectorProvider, ConnectorCredentialMap, CredentialLookup, InpiCredentials } from '../host.js';
export { classifyInpiIdentityAddress, createSyntheticIdentity, InpiIdentityError, type InpiEndpoint, type InpiIdentity, type InpiRunKind, type SyntheticIdentity, type ValidatedIdentity, } from './identity.js';
export { parseInpiRecord } from './record.js';
export { parseInpiSearch } from './search.js';
export { createInpiSession, INPI_HOST, type InpiSession } from './session.js';
export { INPI_EXCHANGE_TIMEOUT_MS, InpiHostRefusal } from './exchange.js';
export { createInpiAuthClient, INPI_AUTHENTICATE_URL, INPI_LOGIN_URL, type InpiAuthClient } from './auth.js';
export { createInpiApiClient, INPI_PATENTS_API, type InpiApiClient, type InpiCollection, type InpiIdentityProvider, type InpiSearchInput } from './api.js';
export type { InpiExchangeFailure, InpiExchangeFailureKind, InpiExchangeResult, InpiLifeEntry, InpiRetryAfter, InpiParseFailure, InpiParseFailureKind, InpiParseResult, InpiRecord, InpiSearchHit, InpiSearchPage, InpiSyntheticMark, } from './types.js';
export type { InpiExpectation } from './mark.js';
//# sourceMappingURL=index.d.ts.map