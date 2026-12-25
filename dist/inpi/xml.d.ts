export interface XmlNode {
    readonly '#name': string;
    readonly $?: Readonly<Record<string, string>>;
    readonly _?: string;
    readonly $$?: readonly XmlNode[];
}
/** The root element, or null when the text is not well-formed XML. */
export declare function readXml(text: string): Promise<XmlNode | null>;
export declare function children(node: XmlNode | undefined, name?: string): XmlNode[];
export declare function child(node: XmlNode | undefined, name: string): XmlNode | undefined;
/** The text of an element, trimmed; null when it is absent or empty. */
export declare function text(node: XmlNode | undefined): string | null;
export declare function attribute(node: XmlNode | undefined, name: string): string | undefined;
//# sourceMappingURL=xml.d.ts.map