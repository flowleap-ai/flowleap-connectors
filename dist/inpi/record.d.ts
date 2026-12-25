import { type InpiExpectation } from './mark.js';
import type { InpiParseResult, InpiRecord } from './types.js';
/**
 * Parse one record. `expect` comes from the caller's identity (./mark.ts). A refused record is never returned in part.
 */
export declare function parseInpiRecord(xml: string, options: {
    expect: InpiExpectation;
}): Promise<InpiParseResult<InpiRecord>>;
//# sourceMappingURL=record.d.ts.map