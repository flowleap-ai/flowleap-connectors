/**
 * The machine-readable name of the rule, carried on every response that names
 * a representative publication so a consumer can tell that two surfaces agree
 * BY CONSTRUCTION rather than by coincidence.
 */
export declare const REPRESENTATIVE_PUBLICATION_RULE = "first-grant-else-earliest";
/** The rule in one sentence, for docs and for prose notes in responses. */
export declare const REPRESENTATIVE_PUBLICATION_RULE_TEXT: string;
/** One publication of a member, as far as choosing between them needs it. */
export interface PublicationCandidate {
    /** Rendered publication number, e.g. "US7722129B2". */
    publication: string;
    /** True when THIS source says the publication is a grant — see the header. */
    isGrant: boolean;
}
/**
 * The representative publication among a member's publications: the first
 * grant, else the earliest.
 *
 * `candidates` must be ordered EARLIEST PUBLICATION FIRST — the "else earliest"
 * half of the rule is the first element, and among several grants the first one
 * is the first grant. Callers hold the dates (or a date-ordered query) and the
 * ordering is theirs to get right.
 *
 * Returns the chosen candidate so a caller can read its other fields, or null
 * when the member has no publication at all: an unpublished filing has no
 * number to cite, and saying so is the honest answer (#419).
 */
export declare function representativePublication<T extends PublicationCandidate>(candidates: T[]): T | null;
/**
 * The same rule where the source has already resolved both halves — PATSTAT's
 * family and priority SQL computes `first_grant_publn` and `earliest_publn` per
 * application, so the choice is the one `??`. Kept here rather than inlined so
 * a reader of those two lines lands on the rule.
 */
export declare function representativeOf(firstGrantPublication: string | null | undefined, earliestPublication: string | null | undefined): string | null;
/**
 * True when a kind code says the publication is a granted right.
 *
 * `B` is a grant at the EPO, the USPTO (from 2001) and WIPO-aligned offices;
 * `C` is a US reissue or re-examination certificate and the German-style grant
 * after examination. Everything else — `A` included — is false rather than
 * guessed, because a pre-2001 US grant also carries `A` and a confident wrong
 * answer is the failure this whole area exists to prevent. Such a member falls
 * through to the earliest-publication half of the rule, which for those
 * families still returns a number a reader can look up.
 */
export declare function isGrantKind(kind: string | null | undefined): boolean;
/**
 * {@link isGrantKind} for a rendered publication number whose kind code is not
 * held separately, e.g. "US7722129B2" → true. False when the number carries no
 * kind code at all, which is not evidence either way and is not guessed.
 */
export declare function isGrantPublication(publication: string | null | undefined): boolean;
/**
 * One family member — one application — and the single number to cite for it.
 *
 * The same shape on every surface that reports it, deliberately: two responses
 * that disagree should be diffable side by side.
 */
export interface RepresentativeMember {
    /**
     * The member's application in DOCDB's format, e.g. "US10374408 (A)" — the
     * same string `get_family` members carry as `docdbApplication`. It reads
     * like a filing number for US and is not one (this is USPTO application
     * 12/103,744), so never print it as one (#419).
     *
     * null when the read could not place a publication in a member — see
     * {@link FamilyRepresentatives.members}.
     */
    application: string | null;
    /**
     * The number to cite for this member: its first grant, else its earliest
     * publication. null when the member never published, or when this read
     * could not determine it.
     */
    representativePublication: string | null;
    /** True when {@link representativePublication} is a grant by its kind code. */
    isGrant: boolean;
    /** The publications of this member that THIS read listed, earliest first. */
    publications: string[];
}
/** The representative-publication block carried by a family read. */
export interface FamilyRepresentatives {
    /** {@link REPRESENTATIVE_PUBLICATION_RULE} — the same tag on every surface. */
    rule: typeof REPRESENTATIVE_PUBLICATION_RULE;
    /**
     * One entry per family member, in the order the read lists them. An entry
     * with a null `application` holds publications this read could not place in
     * any member; it names no representative rather than guessing one.
     */
    members: RepresentativeMember[];
    /** Prose the reading model acts on. */
    note: string;
}
//# sourceMappingURL=representative-publication.d.ts.map