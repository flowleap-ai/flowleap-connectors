/**
 * A small reading layer over xml2js for the INPI answers: every element keeps
 * its children in document order (`$$`), so the register entries keep the
 * order INPI gives them. Comments are dropped by the parser.
 */
import { parseStringPromise } from 'xml2js';
/** The root element, or null when the text is not well-formed XML. */
export async function readXml(text) {
    try {
        const parsed = (await parseStringPromise(text, { explicitChildren: true, preserveChildrenOrder: true }));
        if (!parsed)
            return null;
        const [root] = Object.values(parsed);
        return root ?? null;
    }
    catch {
        return null;
    }
}
export function children(node, name) {
    const all = node?.$$ ?? [];
    return name === undefined ? [...all] : all.filter((child) => child['#name'] === name);
}
export function child(node, name) {
    return node?.$$?.find((item) => item['#name'] === name);
}
/** The text of an element, trimmed; null when it is absent or empty. */
export function text(node) {
    const value = node?._?.trim();
    return value ? value : null;
}
export function attribute(node, name) {
    return node?.$?.[name];
}
//# sourceMappingURL=xml.js.map