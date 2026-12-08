import type { EquivalentsFamilyData, FamilyMember } from '../ops/types.js';
import { type FamilyRepresentatives } from '../representative-publication.js';
import type { ToolContext } from './definition.js';
/** One extended-family publication the simple family does not list. */
export interface MissingPublication {
    /** Citable publication number, e.g. "US7722129B2". */
    publication: string;
    /** Kind code as OPS wrote it, or null when OPS served none. */
    kind: string | null;
    /**
     * True when the kind code says this is a granted patent rather than a
     * pre-grant publication — `isGrantKind` in
     * `lib/representative-publication.ts`, which is also the grant half of the
     * representative-publication rule. `A` is left false rather than guessed,
     * because a pre-2001 US grant carries it too and an unqualified guess is
     * exactly the kind of confident wrong answer this module exists to prevent.
     */
    isGrant: boolean;
}
/**
 * What the simple family leaves out, attached to the simple-family response
 * when the extended family holds publications it does not list.
 */
export interface ExtendedFamilyCoverage {
    /** The tool that serves the extended family. Named so an agent can act on this. */
    tool: 'get_family';
    /** Distinct publications in the extended INPADOC family. */
    extendedFamilyPublications: number;
    /** How many of those this simple-family list does not contain. */
    missingPublicationCount: number;
    /** Those publications, up to {@link MAX_LISTED_PUBLICATIONS}. */
    missingPublications: MissingPublication[];
    /** How many of the missing ones are granted patents (see {@link MissingPublication.isGrant}). */
    missingGrantCount: number;
    /** Prose the reading model acts on. */
    note: string;
}
/** The simple-family response plus whichever of the two blocks it earns. */
export type EquivalentsFamilyWithCoverage = EquivalentsFamilyData & {
    extendedFamily?: ExtendedFamilyCoverage;
    /**
     * The representative publication of each member this list returned (#451).
     * Absent when the extended read failed, or when no listed publication could
     * be placed in a member — never guessed.
     */
    representatives?: FamilyRepresentatives;
};
/**
 * Attach the coverage note to a simple-family response when the extended
 * family holds publications the simple family does not.
 *
 * Add-only and best-effort: if the extended read fails, rate-limits or returns
 * nothing more, the simple-family payload is returned exactly as before with no
 * `extendedFamily` key. A probe must never turn a working family read into an
 * error, least of all under the EPO backpressure the OPS path has already been
 * bitten by.
 */
export declare function withExtendedFamilyCoverage(ctx: ToolContext, simple: EquivalentsFamilyData, documentId: string): Promise<EquivalentsFamilyWithCoverage>;
/** The pure half: the subset comparison, with no upstream call in it. */
export declare function attachCoverage(simple: EquivalentsFamilyData, members: FamilyMember[]): EquivalentsFamilyWithCoverage;
/**
 * Name the representative publication of every member this simple-family list
 * returned, using the member grouping the extended read already carries (#451).
 *
 * The simple family is a flat list of publications with no application behind
 * them — `/equivalents` serves no grouping at all — so the members come from
 * the extended read's `representatives` block. That is deliberate rather than
 * convenient: reusing the extended read's own answer is what makes the two OPS
 * tools agree by construction, where computing it twice is how they came to
 * disagree in the first place.
 *
 * Add-only: a listed publication that cannot be placed in any member is
 * gathered into a trailing entry that names no representative, and when NO row
 * can be placed the block is omitted entirely rather than served empty.
 */
export declare function attachRepresentatives(simple: EquivalentsFamilyWithCoverage, extended: FamilyRepresentatives | undefined): EquivalentsFamilyWithCoverage;
//# sourceMappingURL=family-coverage.d.ts.map