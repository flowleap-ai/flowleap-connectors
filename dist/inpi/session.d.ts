/**
 * The INPI session: the cookie jar of one client instance (ADR 0043
 * decision 4). It is bound to the one INPI host: it takes cookies only from
 * an answer of that host, keeps a cookie only when its `Domain` is that host
 * or its parent `inpi.fr` (RFC 6265 §5.3), and gives cookies only to a
 * request to that host, whatever the `Domain`. No cookie is logged,
 * returned or stored by this package, and a caller cannot read one.
 */
/** The INPI host of the sign-in and of the API (source 1, §3.6 to §4). */
export declare const INPI_HOST = "api-gateway.inpi.fr";
/** One client instance's INPI session. It shows only whether it is signed in. */
export declare class InpiSession {
    /** True once a sign-in stored an access token, until `clear()`. Its expiry is checked before each request. */
    hasSession(): boolean;
    /** Forget every cookie: a new sign-in, new keys or a disconnect start from nothing. */
    clear(): void;
}
/**
 * @internal Keep the cookies of one answer of INPI, received at `now`. Each
 * replaces an older cookie of the same name, in order. The end of a cookie
 * follows RFC 6265 §5.2: `Max-Age` wins over `Expires`; an `Expires` that
 * cannot be read is ignored; a cookie already ended replaces the older one,
 * and is never sent.
 */
export declare function absorbSessionCookies(session: InpiSession, url: string, response: Response, now: number): void;
/** @internal The value of one cookie of the session at `now`; never an expired one. */
export declare function sessionCookie(session: InpiSession, name: string, now: number): string | undefined;
/** @internal The `Cookie` header for a request at `now`, or undefined: never for a host other than INPI's, never with an expired cookie. */
export declare function sessionCookieHeader(session: InpiSession, url: string, pairs: ReadonlyArray<readonly [string, string]>, now: number): string | undefined;
export declare function createInpiSession(): InpiSession;
//# sourceMappingURL=session.d.ts.map