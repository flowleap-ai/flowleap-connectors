/** The two fields of an OPS fault body. Each is absent when the body does not have it. */
export interface OpsFault {
    code?: string;
    message?: string;
}
/** Read the code and the message of an OPS fault body. Not a fault body: an empty object. */
export declare function parseOpsFault(body: string): OpsFault;
/**
 * OPS answered a 4xx. The message keeps the historical `OPS error <status>`
 * start, then the fault code and the fault message when the body has them:
 * `OPS error 404: SERVER.EntityNotFound: No results found`. It never contains
 * the body.
 */
export declare class OpsFaultError extends Error {
    readonly status: number;
    readonly faultCode?: string;
    readonly faultMessage?: string;
    constructor(status: number, fault?: OpsFault);
}
//# sourceMappingURL=fault.d.ts.map