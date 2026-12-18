/**
 * The INPI session: the cookie jar of one client instance (ADR 0043
 * decision 4). It is bound to the one INPI host: it takes cookies only from
 * an answer of that host, keeps a cookie only when its `Domain` is that host
 * or its parent `inpi.fr` (RFC 6265 §5.3), and gives cookies only to a
 * request to that host, whatever the `Domain`. No cookie is logged,
 * returned or stored by this package, and a caller cannot read one.
 */

/** The INPI host of the sign-in and of the API (source 1, §3.6 to §4). */
export const INPI_HOST = 'api-gateway.inpi.fr';

function isInpiUrl(url: URL): boolean {
	return url.protocol === 'https:' && url.hostname === INPI_HOST;
}

/**
 * The `Domain` values INPI's host may set: itself, or its parent (RFC 6265
 * §5.3). Never another host, nor a public suffix. Which one INPI really sets
 * is an assumption, to check with a real account.
 */
const INPI_COOKIE_DOMAINS: ReadonlySet<string> = new Set([INPI_HOST, 'inpi.fr']);

function domainMatches(domain: string): boolean {
	const bare = domain.trim().replace(/^\./, '').toLowerCase();
	return INPI_COOKIE_DOMAINS.has(bare);
}

/**
 * The cookies of each session. They live here, outside the session object, so
 * that no property, method, serialization or inspection of a session reaches
 * them. Only this package's clients read or write them, through the functions
 * below, which the subpath `./inpi` does not export.
 */
/** One cookie: its value, and the instant it ends (ms), if it has one. */
interface StoredCookie {
	readonly value: string;
	readonly expiresAt?: number;
}

const jars = new WeakMap<InpiSession, Map<string, StoredCookie>>();

function jarOf(session: InpiSession): Map<string, StoredCookie> {
	let jar = jars.get(session);
	if (!jar) {
		jar = new Map();
		jars.set(session, jar);
	}
	return jar;
}

/** The value of one cookie at `now`, or undefined; an expired cookie is dropped. */
function liveValue(jar: Map<string, StoredCookie>, name: string, now: number): string | undefined {
	const cookie = jar.get(name);
	if (!cookie) return undefined;
	if (cookie.expiresAt !== undefined && cookie.expiresAt <= now) {
		jar.delete(name);
		return undefined;
	}
	return cookie.value;
}

/** One client instance's INPI session. It shows only whether it is signed in. */
export class InpiSession {
	/** True once a sign-in stored an access token, until `clear()`. Its expiry is checked before each request. */
	hasSession(): boolean {
		return jarOf(this).has('access_token');
	}

	/** Forget every cookie: a new sign-in, new keys or a disconnect start from nothing. */
	clear(): void {
		jarOf(this).clear();
	}
}

/**
 * @internal Keep the cookies of one answer of INPI, received at `now`. Each
 * replaces an older cookie of the same name, in order. The end of a cookie
 * follows RFC 6265 §5.2: `Max-Age` wins over `Expires`; an `Expires` that
 * cannot be read is ignored; a cookie already ended replaces the older one,
 * and is never sent.
 */
export function absorbSessionCookies(session: InpiSession, url: string, response: Response, now: number): void {
	if (!isInpiUrl(new URL(url))) return;
	const jar = jarOf(session);
	for (const line of response.headers.getSetCookie()) {
		const [pair, ...attributes] = line.split(';');
		const separator = pair?.indexOf('=') ?? -1;
		if (!pair || separator <= 0) continue;
		const name = pair.slice(0, separator).trim();
		const value = pair.slice(separator + 1).trim();
		let keep = true;
		let maxAgeEnd: number | undefined;
		let expiresEnd: number | undefined;
		for (const attribute of attributes) {
			const [key, ...rest] = attribute.split('=');
			const field = key?.trim().toLowerCase();
			const fieldValue = rest.join('=').trim();
			if (field === 'domain' && !domainMatches(fieldValue)) keep = false;
			if (field === 'max-age' && /^-?\d+$/.test(fieldValue)) maxAgeEnd = now + Number(fieldValue) * 1000;
			if (field === 'expires' && !Number.isNaN(Date.parse(fieldValue))) expiresEnd = Date.parse(fieldValue);
		}
		if (!keep) continue;
		// A cookie that has already ended still replaces the older one; it is never sent (liveValue).
		const expiresAt = maxAgeEnd ?? expiresEnd;
		jar.set(name, expiresAt === undefined ? { value } : { value, expiresAt });
	}
}

/** @internal The value of one cookie of the session at `now`; never an expired one. */
export function sessionCookie(session: InpiSession, name: string, now: number): string | undefined {
	return liveValue(jarOf(session), name, now);
}

/** @internal The `Cookie` header for a request at `now`, or undefined: never for a host other than INPI's, never with an expired cookie. */
export function sessionCookieHeader(session: InpiSession, url: string, pairs: ReadonlyArray<readonly [string, string]>, now: number): string | undefined {
	if (!isInpiUrl(new URL(url))) return undefined;
	const jar = jarOf(session);
	const parts = pairs.flatMap(([cookieName, sentAs]) => {
		const value = liveValue(jar, cookieName, now);
		return value === undefined ? [] : [`${sentAs}=${value}`];
	});
	return parts.length > 0 ? parts.join('; ') : undefined;
}

export function createInpiSession(): InpiSession {
	return new InpiSession();
}
