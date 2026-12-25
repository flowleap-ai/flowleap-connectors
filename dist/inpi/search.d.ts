/**
 * The parser of an INPI search answer (`POST …/brevets/search`).
 *
 * INPI's guide does not show this answer. The shape read here,
 * `<response><count/><results><result documentId><field name><value/>`,
 * follows a third party's observation (inpi-patent-harvester, MIT) and is the
 * shape that FlowLeap's INPI double serves. It is not an INPI contract: it is
 * checked against INPI with a real account, after C1.
 */
import { type InpiExpectation } from './mark.js';
import type { InpiParseResult, InpiSearchPage } from './types.js';
/** Parse one page of hits. One refused hit refuses the whole page: no hit is returned. */
export declare function parseInpiSearch(xml: string, options: {
    expect: InpiExpectation;
}): Promise<InpiParseResult<InpiSearchPage>>;
//# sourceMappingURL=search.d.ts.map