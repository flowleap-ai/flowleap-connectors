/**
 * The XML answers of DPMAconnectPlus, parsed and checked.
 *
 * Sources of the shapes: the official schema `DE-PATGBM-RegisterExt.xsd`
 * (the DPMA extension of WIPO ST.36) for a register record, and recorded
 * answers of the live service for the hit list and the failure answers (see
 * `__fixtures__/README.md`). The schema of the hit list is not public.
 *
 * The fields follow the Go client github.com/patent-dev/dpma-connect-plus
 * (`xml.go`, `errors.go`; MIT licence, Copyright (c) Funktionslust GmbH /
 * patent.dev, read at commit 98bb7f7). The licence text is in
 * THIRD_PARTY_NOTICES.md of this package.
 *
 * A schema here names only the fields the clients read. An element the DPMA
 * adds later does not fail a parse.
 */
import { type DpmaFailure, type DpmaHitList, type DpmaRegisterRecord } from './types.js';
/**
 * Read a failure answer of the DPMA. The DPMA sends failures as XML bodies:
 * an `Error` element for a refused login, a refused value, missing permission
 * or a missing resource, and a `Transaction` element for "data not available"
 * (the patent service also puts it inside an element named
 * `TradeMarkTransactionBody`).
 * @returns the failure, or undefined when the body is not a failure answer.
 */
export declare function failureFromXml(parsed: unknown): DpmaFailure | undefined;
type Parsed<T> = {
    readonly ok: true;
    readonly data: T;
} | {
    readonly ok: false;
    readonly error: DpmaFailure;
};
/**
 * Parse the answer of an expert search.
 *
 * A hit list with no hit and a message, and with no `maxHitsReached`, is the
 * answer of the DPMA to a query it cannot read: kind `query`. A hit list with
 * `maxHitsReached="true"` (on the list or on its database counter) is a cut
 * list: `limited`.
 */
export declare function parseDpmaHitList(body: string): Promise<Parsed<DpmaHitList>>;
/** Parse the answer of `getRegisterInfo`: one register record. */
export declare function parseDpmaRegisterRecord(body: string): Promise<Parsed<DpmaRegisterRecord>>;
/** Read a failure answer from a raw body. Undefined when the body is not XML or not a failure. */
export declare function parseDpmaFailure(body: string): Promise<DpmaFailure | undefined>;
export {};
//# sourceMappingURL=wire.d.ts.map