export declare function xmlToJson(xml: string, options?: {
    preserveClaimOrder?: boolean;
}): Promise<any>;
export declare function extractBiblio(data: any): any;
/** A provider claim number is an anchor, not the paragraph's position in an array. */
export interface NumberedClaim {
    number: string;
    text: string;
}
/** OPS supplies either numbered claim nodes or flat text with printed numbers. */
export declare function extractNumberedClaims(data: any, lang?: string): {
    claims: NumberedClaim[];
    language: string;
    unsegmentedText?: string;
};
/** String-array compatibility; unaddressable source text must not be discarded. */
export declare function extractClaims(data: any, lang?: string): string[];
export declare function extractDescription(data: any, lang?: string): string;
//# sourceMappingURL=xml-to-json.d.ts.map