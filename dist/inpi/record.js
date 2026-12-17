/**
 * The parser of an INPI record: the XML `<fr-patent-document>` of INPI's
 * schema `fr-st36Externe` (ADR 0043, the facts). The element names follow the
 * notices as observed by a third party (inpi-patent-harvester, MIT); they are
 * checked against INPI with a real account after C1. The parser reads what it
 * knows and keeps the whole record (`xml`).
 */
import { attribute, child, children, readXml, text } from './xml.js';
import { checkSyntheticMark, SYNTHETIC_ATTRIBUTE } from './mark.js';
function documentId(reference) {
    const id = child(reference, 'document-id');
    return {
        country: text(child(id, 'country')),
        number: text(child(id, 'doc-number')),
        kind: text(child(id, 'kind')),
        date: text(child(id, 'date')),
    };
}
/** The rendering INPI marks `inpi`, else the first one. */
function preferInpi(references) {
    return references.find((reference) => attribute(reference, 'data-format') === 'inpi') ?? references[0];
}
function name(addressbook) {
    const organisation = text(child(addressbook, 'orgname'));
    if (organisation)
        return organisation;
    const person = [text(child(addressbook, 'first-name')), text(child(addressbook, 'last-name'))].filter(Boolean).join(' ');
    return person || null;
}
/** One name for each party. INPI gives a party twice (`liste`, `notice`); the `liste` rendering wins. */
function partyNames(container) {
    const bySequence = new Map();
    for (const party of children(container)) {
        const sequence = attribute(party, 'sequence') ?? String(bySequence.size);
        const kept = bySequence.get(sequence);
        if (!kept || (attribute(kept, 'data-format') !== 'liste' && attribute(party, 'data-format') === 'liste'))
            bySequence.set(sequence, party);
    }
    return [...bySequence.values()].map((party) => name(child(party, 'addressbook'))).filter((value) => value !== null);
}
function lifeEntry(node) {
    const entry = { tag: node['#name'] };
    const registeredNumber = text(child(node, 'registered-number'));
    const date = text(child(node, 'date'));
    const code = text(child(node, 'fr-code-inscription'));
    const label = text(child(node, 'fr-nature-inscription'));
    const bopi = text(child(node, 'fr-bopinum'));
    if (registeredNumber)
        entry.registeredNumber = registeredNumber;
    if (date)
        entry.date = date;
    if (code)
        entry.code = code;
    if (label)
        entry.label = label;
    if (bopi)
        entry.bopi = bopi;
    return entry;
}
/**
 * Parse one record. `expect` comes from the caller's identity (./mark.ts). A refused record is never returned in part.
 */
export async function parseInpiRecord(xml, options) {
    const root = await readXml(xml);
    if (!root || root['#name'] !== 'fr-patent-document') {
        return { ok: false, error: { kind: 'malformed', message: 'The answer is not an INPI record (<fr-patent-document>).' } };
    }
    const mark = checkSyntheticMark(attribute(root, SYNTHETIC_ATTRIBUTE), options.expect, 'the record');
    if (!mark.ok)
        return mark;
    const bibliographic = child(root, 'fr-bibliographic-data');
    const publicationReference = preferInpi(children(child(bibliographic, 'fr-publication-data'), 'fr-publication-reference'));
    const publication = documentId(publicationReference);
    const application = documentId(preferInpi(children(bibliographic, 'fr-application-reference')));
    const parties = child(bibliographic, 'parties');
    return {
        ok: true,
        data: {
            synthetic: mark.synthetic,
            publication: publicationReference
                ? {
                    country: publication.country,
                    number: publication.number,
                    kind: publication.kind,
                    date: publication.date,
                    bopi: text(child(publicationReference, 'fr-bopinum')),
                    nature: text(child(publicationReference, 'fr-nature')),
                }
                : null,
            application: { country: application.country, number: application.number, date: application.date },
            currentKind: attribute(root, 'kind') ?? null,
            familyId: attribute(root, 'family-id') ?? null,
            title: text(child(bibliographic, 'invention-title')),
            parties: {
                applicants: partyNames(child(parties, 'applicants')),
                inventors: partyNames(child(parties, 'inventors')),
                agents: partyNames(child(parties, 'agents')),
                owners: partyNames(child(bibliographic, 'fr-owners')),
            },
            life: children(child(root, 'fr-patent-life')).map(lifeEntry),
            xml,
        },
    };
}
//# sourceMappingURL=record.js.map