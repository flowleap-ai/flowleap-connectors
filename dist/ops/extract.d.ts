import { type FamilyRepresentatives } from '../representative-publication.js';
import type { AbstractResponse, EquivalentPatent, EquivalentsFamilyData, FamilyBiblioMember, FamilyLegalEvent, FamilyMember, FulltextInquiryResponse, FulltextSectionsData, ImageInquiryData, LegalEvent, ProceduralStep, RegisterBiblioResponse, RegisterSearchItem, RegisterEvent, UnitaryPatentResponse } from './types.js';
/** A publication reference from a search result, before formatting. */
export interface PublicationRef {
    country: string;
    number: string;
    kind: string;
    date: string | null;
}
/**
 * Extract the total count and publication references from a search response.
 * Handles every key spelling the old walkers tolerated ('ops:'-prefixed and
 * plain, wrapped and unwrapped).
 */
export declare function extractSearchRefs(json: any): {
    total: number;
    refs: PublicationRef[];
};
/** Format a publication reference as the EPODOC-style docId the routes emit. */
export declare function formatRefDocId(ref: PublicationRef): string;
/** Extract the abstract (English preferred) from an exchange-document response. */
export declare function extractAbstract(data: any): Pick<AbstractResponse, 'abstract' | 'lang'>;
/**
 * Extract fulltext availability from an inquiry response
 * (fulltext-inquiry → inquiry-result[] → fulltext-instance[]).
 */
export declare function extractFulltextAvailability(data: any): FulltextInquiryResponse;
/**
 * Legacy fulltext-availability walker (fulltext-documents → fulltext-format)
 * behind the direct-call getFulltextAvailability surface.
 */
export declare function extractFulltextSections(json: any, cleanedDoc: string): FulltextSectionsData;
/** Available description languages from a fulltext response (upper-cased). */
export declare function extractDescriptionLanguages(json: any): string[];
/**
 * The representative publication of every member of the family — one entry per
 * APPLICATION, which is what a family member is, where `members` is a flat list
 * of publication, application and priority rows (#451).
 *
 * This is the block that stops an agent citing a pre-grant publication for a
 * member that has granted: the EP member of EP2110298's family publishes as
 * A2, A3 and B1, and the representative here is EP2110298B1 rather than the
 * A2 that comes first by date.
 *
 * It is computed from the RAW response rather than from `members`, which is
 * why it was already right when `members` was dropping the grant (#455); that
 * independence is kept deliberately, and `tests/family-representative-lockstep`
 * now asserts the two agree instead of leaving it to be hoped for.
 */
export declare function extractFamilyRepresentatives(data: any): FamilyRepresentatives;
/**
 * Extract the family RECORDS: the publication, application and priority rows
 * OPS serves, deduplicated by country + number + kind.
 *
 * Record grain, not member grain — a member that published three times has
 * three publication rows here, and its application appears once. The member
 * list, one entry per application, is {@link extractFamilyRepresentatives};
 * the two are counted separately in the response (`recordCount` /
 * `memberCount`) so neither grain can be mistaken for the other (#455).
 *
 * Every record carries `publication`, the number to cite. Application and
 * priority records carry their raw DOCDB value as `docdbApplication` too, named
 * for what it is — #419 and its PATSTAT fix in `lib/patstat-graph` are the same
 * bug on the other path, and the two now name the two numbers the same way.
 */
export declare function extractFamilyMembers(data: any): FamilyMember[];
/**
 * Legacy family walker over the published-data equivalents endpoint
 * (exchange-documents), behind the direct-call getFamilyData surface and the
 * EPO Enrichment family field.
 */
export declare function extractEquivalentsFamily(json: any, cleanedDoc: string): EquivalentsFamilyData;
/**
 * Extract legal events (patent-family format, events nested under
 * family-member.legal), sorted newest first.
 */
export declare function extractLegalEvents(data: any): LegalEvent[];
/**
 * The two dates of the legal record that are not events: the filing date of the
 * application and the date of the B publication (the grant). OPS lists each
 * publication of the application as one family-member, with the same application
 * reference. Both are absent when the record does not carry them.
 */
export declare function extractLegalRecordDates(data: any): {
    filingDate?: string;
    grantDate?: string;
};
/**
 * One legal event as the state roll-up reads it: the code, the date, and the two lists.
 * `date` is optional here because `extractLegalEvents` writes `''` when the OPS record
 * carries none, and an empty date must sort oldest rather than throw off the compare.
 */
type StateCoverageEvent = Pick<LegalEvent, 'code' | 'designatedStates' | 'extensionStates'> & {
    date?: string;
};
/**
 * Roll the per-event state lists up into one reading of what an EP filing covers:
 * the designated contracting states of its most recent AK event and the
 * extension/validation states of its most recent AX event.
 *
 * Most recent, not the union of every event: an EP application republishes AK at each
 * publication (A1, then B1) and the set can be NARROWED in between when the applicant
 * drops designations, so the latest event is the current designation and a union would
 * report states that are no longer designated.
 *
 * Recency is read off the event date here, not off the order the events arrive in. Both
 * legal extractors do sort newest first, but a roll-up that silently depends on that
 * would answer the WIDER, superseded designation set the day the sort changes — the
 * exact failure the union was rejected for. A dated event always beats an undated one;
 * among events that are all undated, the first one wins, which keeps the caller's order.
 *
 * An event whose list did not parse is skipped, and an older AK event can then answer.
 * That is deliberate: a malformed OPS block is a gap in the record, not a statement that
 * the filing designates nothing, and reporting [] for it would be indistinguishable from
 * the genuine "designates no states" answer this function gives a non-EP document. The
 * cost is that the answer can then be a superseded, WIDER set; the tool docs say so.
 *
 * Non-EP documents and pre-AK applications simply have no such events: both lists come
 * back empty, which reads as "this record designates no states", never as an error.
 */
export declare function extractStateCoverage(events: ReadonlyArray<StateCoverageEvent>): {
    designatedStates: string[];
    extensionStates: string[];
};
/** Extract equivalent publications (equivalents-inquiry / patent-family). */
export declare function extractEquivalents(data: any): EquivalentPatent[];
/** Extract the converted number from a standardization response. */
export declare function extractConvertedNumber(data: any): string;
/** Extract EP Register bibliographic data (title, applicants, status, dates). */
export declare function extractRegisterBiblio(data: any, docId: string): RegisterBiblioResponse;
/**
 * One page of an EP Register search with the `biblio` constituent
 * (`/register/search/biblio`): OPS's total for the query and one row per
 * register document, each the same register document the biblio read
 * parses, so the rows reuse that parser. A row is keyed by the application's
 * earliest EP publication; a document the register has not published yet
 * keeps a null `docId` and its application number.
 */
export declare function extractRegisterSearch(data: any): {
    total: number;
    docs: RegisterSearchItem[];
};
/** Extract EP Register events (procedural-data or ep-patent-statuses), newest first. */
export declare function extractRegisterEvents(data: any): RegisterEvent[];
/** Extract EP Register procedural steps with phase, newest first. */
export declare function extractProceduralSteps(data: any): ProceduralStep[];
/** Extract Unitary Patent Protection data. */
export declare function extractUnitaryPatent(data: any, docId: string): UnitaryPatentResponse;
/** Extract family members with bibliographic details (title, applicants). */
export declare function extractFamilyBiblioMembers(data: any): {
    members: FamilyBiblioMember[];
    familyId?: string;
};
/** Extract legal events for every family member, newest first. */
export declare function extractFamilyLegalEvents(data: any): FamilyLegalEvent[];
/** Extract image inquiry metadata (formats, page counts, drawing start page). */
export declare function extractImageInquiry(json: any, cleanedDoc: string): ImageInquiryData;
export {};
//# sourceMappingURL=extract.d.ts.map