/**
 * The result types of the INPI client (`@flowleap/connectors/inpi`).
 */
/** The only value of the synthetic mark: the INPI double of FlowLeap (ADR 0043 T20). */
export type InpiSyntheticMark = 'inpi-double';
/** Why a parser gave no data. */
export type InpiParseFailureKind = 
/** A synthetic answer was expected, and a record or a hit has no mark. */
'synthetic-mark-missing'
/** A record or a hit carries a mark with a value other than `inpi-double`. */
 | 'synthetic-mark-unknown'
/** Real data was expected, and a record or a hit carries the mark. */
 | 'synthetic-mark-in-real-data'
/** The answer is not the XML that the parser knows. */
 | 'malformed';
export interface InpiParseFailure {
    readonly kind: InpiParseFailureKind;
    readonly message: string;
}
export type InpiParseResult<T> = {
    readonly ok: true;
    readonly data: T;
} | {
    readonly ok: false;
    readonly error: InpiParseFailure;
};
/** One child of `<fr-patent-life>`, as INPI gives it. Dates are written as INPI writes them (`YYYYMMDD`). */
export interface InpiLifeEntry {
    readonly tag: string;
    readonly registeredNumber?: string;
    readonly date?: string;
    readonly code?: string;
    readonly label?: string;
    readonly bopi?: string;
}
export interface InpiRecord {
    /** `inpi-double` for a record of the INPI double; null for a real record. */
    readonly synthetic: InpiSyntheticMark | null;
    readonly publication: {
        readonly country: string | null;
        readonly number: string | null;
        readonly kind: string | null;
        readonly date: string | null;
        /** The BOPI issue, `YYYY-WW`. */
        readonly bopi: string | null;
        /** For example "Demande française" or "Certificat d'utilité". */
        readonly nature: string | null;
    } | null;
    readonly application: {
        readonly country: string | null;
        readonly number: string | null;
        readonly date: string | null;
    };
    /** The current kind code of the record (`kind` of the root). */
    readonly currentKind: string | null;
    readonly familyId: string | null;
    readonly title: string | null;
    readonly parties: {
        readonly applicants: readonly string[];
        readonly inventors: readonly string[];
        readonly agents: readonly string[];
        readonly owners: readonly string[];
    };
    /** The entries of `<fr-patent-life>`, in INPI's order. */
    readonly life: readonly InpiLifeEntry[];
    /** The whole record, as INPI gave it. */
    readonly xml: string;
}
/** One hit of a search: its document and the fields INPI gives for it, as INPI writes them. */
export interface InpiSearchHit {
    readonly documentId: string;
    /** `inpi-double` for a hit of the INPI double; null for a real hit. */
    readonly synthetic: InpiSyntheticMark | null;
    readonly fields: Readonly<Record<string, readonly string[]>>;
}
/** One page of a search: the total that INPI counts, and the hits of this page. */
export interface InpiSearchPage {
    readonly count: number;
    readonly hits: readonly InpiSearchHit[];
}
/**
 * INPI's `Retry-After`, read: a number of seconds, or `'unrepresentable'` when
 * the header was supplied but its value cannot be read or represented reliably
 * (the pause is never dropped or shortened).
 */
export type InpiRetryAfter = number | 'unrepresentable';
/** Why an exchange with INPI gave no data. */
export type InpiExchangeFailureKind = 
/** No INPI account on this host. No request was sent. */
'not_configured'
/** The host holds an account but refuses it to this caller. No request was sent. */
 | 'keys_required'
/** The host refused the exchange before any byte left. */
 | 'refused_by_host'
/** No session: sign in first. No request was sent. */
 | 'no_session'
/** The API client has no identity, or an identity it refuses. No request was sent. */
 | 'no_identity' | 'identity_refused'
/** The input cannot be sent (a number, a position, a size). No request was sent. */
 | 'bad_input'
/**
 * The sign-in did not start: INPI's first answer (a 401 or a 2xx) gave no
 * usable `XSRF-TOKEN`, so the login was never sent and the account never
 * left. Never a refusal of the account. `status` is INPI's, for diagnosis.
 */
 | 'sign_in_not_started'
/**
 * INPI answered 401 to the login, which carried the account. This is what
 * INPI did, not a diagnosis: the keys may be wrong, or INPI may require an
 * identity that the sign-in does not send (ADR 0043 decision 14). The
 * package cannot tell them apart (it never returns INPI's answer), so this
 * kind alone is not proof that the keys are wrong: the host decides.
 */
 | 'unauthorized'
/**
 * INPI answered 401 to an API call (`getRecord`, `search`): it no longer
 * accepts the session. It says nothing of the account, which this call
 * never sends.
 */
 | 'session_refused' | 'bad_request' | 'forbidden' | 'not_found' | 'rate_limited' | 'unavailable' | 'server_error' | 'unexpected_status' | 'timeout' | 'network' | InpiParseFailureKind;
/**
 * A failure of an exchange. Decide on `kind`, never on `status`: the same 401
 * is `sign_in_not_started`, `unauthorized` or `session_refused`, by where it came.
 */
export interface InpiExchangeFailure {
    readonly kind: InpiExchangeFailureKind;
    /** Fixed text of this package: never a key, a cookie or an answer of INPI. */
    readonly message: string;
    /** The HTTP status of INPI's answer, when there was one: for diagnosis, not for deciding. */
    readonly status?: number;
    /** For a 429 or a 503: absent when INPI sent no `Retry-After`; else the seconds to wait, or `'unrepresentable'`. */
    readonly retryAfterSeconds?: InpiRetryAfter;
}
export type InpiExchangeResult<T> = {
    readonly ok: true;
    readonly data: T;
} | {
    readonly ok: false;
    readonly error: InpiExchangeFailure;
};
//# sourceMappingURL=types.d.ts.map