import { exchange, failureOfStatus } from './exchange.js';
import { identityRefusal } from './identity.js';
import { parseInpiRecord } from './record.js';
import { parseInpiSearch } from './search.js';
import { INPI_HOST, sessionCookie, sessionCookieHeader } from './session.js';
export const INPI_PATENTS_API = `https://${INPI_HOST}/services/apidiffusion/api/brevets`;
const COLLECTIONS = ['FR', 'EP', 'WO', 'CCP'];
/** `position` and `size` each go from 0 to 500 (source 1, §4.4). */
const MAX_POSITION = 500;
const MAX_SIZE = 500;
/** A publication number as a path segment: letters and digits only. */
const PUBLICATION_NUMBER = /^[A-Za-z0-9]{4,20}$/;
function refuse(kind, message) {
    return { ok: false, error: { kind, message } };
}
const IDENTITY_REFUSALS = {
    'no-identity': 'INPI identity not configured: no API call is sent without one.',
    'not-issued': 'A synthetic identity must be made by createSyntheticIdentity.',
    'invalid-address': 'The production client refuses an identity with no valid address.',
    'documentation-address': 'The production client refuses an address reserved for documentation.',
    'production-disabled': 'INPI identity not configured: no production identity can be made yet.',
};
function searchInputProblem(input) {
    if (!Array.isArray(input.collections) || input.collections.length === 0 || input.collections.some((collection) => !COLLECTIONS.includes(collection))) {
        return `The collections must be some of ${COLLECTIONS.join(', ')}.`;
    }
    if (typeof input.query !== 'string' || input.query.trim() === '')
        return 'The query is empty.';
    if (!Number.isInteger(input.position) || input.position < 0 || input.position > MAX_POSITION)
        return `The position goes from 0 to ${MAX_POSITION}.`;
    if (!Number.isInteger(input.size) || input.size < 0 || input.size > MAX_SIZE)
        return `The size goes from 0 to ${MAX_SIZE}.`;
    return null;
}
export function createInpiApiClient(host, session, identityProvider) {
    async function call(request, parse) {
        const identity = identityProvider();
        const refusal = identityRefusal(identity);
        if (refusal || !identity) {
            const reason = refusal ?? 'no-identity';
            return refuse(reason === 'no-identity' ? 'no_identity' : 'identity_refused', IDENTITY_REFUSALS[reason]);
        }
        const expectation = identity.kind === 'validated' ? 'real' : 'synthetic';
        const now = host.now();
        const xsrf = sessionCookie(session, 'XSRF-TOKEN', now);
        const cookie = sessionCookieHeader(session, request.url, [
            ['XSRF-TOKEN', 'XSRF-TOKEN'],
            ['access_token', 'access_token'],
            ['refresh_token', 'session_token'],
        ], now);
        if (!sessionCookie(session, 'access_token', now) || !xsrf || !cookie)
            return refuse('no_session', 'No INPI session: sign in first.');
        const answer = await exchange(host, {
            url: request.url,
            method: request.method,
            headers: {
                Accept: 'application/xml',
                'X-XSRF-TOKEN': xsrf,
                Cookie: cookie,
                'x-forwarded-for': identity.address,
                ...(request.body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            body: request.body,
        });
        if (!answer.ok)
            return answer;
        const failure = failureOfStatus(answer.response, host.now(), 'session_refused');
        if (failure)
            return { ok: false, error: failure };
        return parse(answer.body, { expect: expectation });
    }
    return {
        async getRecord(publicationNumber) {
            if (typeof publicationNumber !== 'string' || !PUBLICATION_NUMBER.test(publicationNumber)) {
                return refuse('bad_input', 'A publication number has 4 to 20 letters and digits.');
            }
            return call({ url: `${INPI_PATENTS_API}/notice/pubnum/${publicationNumber}`, method: 'GET' }, parseInpiRecord);
        },
        async search(input) {
            const problem = searchInputProblem(input);
            if (problem)
                return refuse('bad_input', problem);
            const body = JSON.stringify({ collections: input.collections, query: input.query, position: input.position, size: input.size });
            return call({ url: `${INPI_PATENTS_API}/search`, method: 'POST', body }, parseInpiSearch);
        },
    };
}
//# sourceMappingURL=api.js.map