import { exchange, failureOfStatus, refusalFailure } from './exchange.js';
import { absorbSessionCookies, INPI_HOST, sessionCookie, sessionCookieHeader } from './session.js';
export const INPI_AUTHENTICATE_URL = `https://${INPI_HOST}/services/uaa/api/authenticate`;
export const INPI_LOGIN_URL = `https://${INPI_HOST}/auth/login`;
export function createInpiAuthClient(host, session) {
    return {
        async signIn() {
            const lookup = await host.credentials('inpi');
            if (lookup.status === 'missing')
                return { ok: false, error: { kind: 'not_configured', message: 'No INPI account is configured.' } };
            if (lookup.status === 'required')
                return { ok: false, error: { kind: 'keys_required', message: 'The host does not give its INPI account to this caller.' } };
            session.clear();
            const first = await exchange(host, { url: INPI_AUTHENTICATE_URL, method: 'GET', headers: { Accept: 'application/json' } });
            if (!first.ok)
                return first;
            // Only a 2xx, or a 401 (sign_in_not_started until a usable XSRF-TOKEN says otherwise), may lead to the login.
            const firstFailure = failureOfStatus(first.response, host.now(), 'sign_in_not_started');
            if (firstFailure && firstFailure.kind !== 'sign_in_not_started')
                return { ok: false, error: firstFailure };
            absorbSessionCookies(session, INPI_AUTHENTICATE_URL, first.response, host.now());
            const xsrf = sessionCookie(session, 'XSRF-TOKEN', host.now());
            // The account was never sent: whatever the status, this is not a refused account.
            if (!xsrf)
                return { ok: false, error: refusalFailure('sign_in_not_started', first.response.status) };
            const cookie = sessionCookieHeader(session, INPI_LOGIN_URL, [['XSRF-TOKEN', 'XSRF-TOKEN']], host.now());
            const second = await exchange(host, {
                url: INPI_LOGIN_URL,
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': xsrf,
                    ...(cookie ? { Cookie: cookie } : {}),
                },
                body: JSON.stringify({ username: lookup.credentials.username, password: lookup.credentials.password, rememberMe: true }),
            });
            if (!second.ok)
                return second;
            absorbSessionCookies(session, INPI_LOGIN_URL, second.response, host.now());
            const failure = failureOfStatus(second.response, host.now(), 'unauthorized');
            if (failure) {
                session.clear();
                return { ok: false, error: failure };
            }
            if (!session.hasSession())
                return { ok: false, error: { kind: 'malformed', message: 'INPI accepted the sign-in but gave no access token.' } };
            return { ok: true, data: { signedIn: true } };
        },
    };
}
//# sourceMappingURL=auth.js.map