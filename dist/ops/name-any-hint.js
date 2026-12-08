/*---------------------------------------------------------------------------------------------
 *  Hint for search_patents provider=epo_ops: the CQL relation `any` on a name
 *  index.
 *
 *  In CQL, `any` matches a document that has ANY ONE of the words. On a name
 *  that is almost never what the caller wants, because the legal-form words
 *  (Inc, Labs, Co, Ltd) are in thousands of names. Measured on OPS 2026-11-22:
 *  `pa any "sonavi labs"` answered 27,132 documents (Altis Labs, Cockroach
 *  Labs, …), `pa all "sonavi labs"` and `pa="sonavi labs"` answered the 10
 *  documents of Sonavi Labs; `pa any "hyfe inc"` answered 4.6 million.
 *
 *  This module reads the CQL only. It never changes the query and never runs
 *  a second one. The hint is computed at the tool layer, after the cache read,
 *  so it is not part of a cached payload and no shape version changes.
 *--------------------------------------------------------------------------------------------*/
/** The name indexes of the OPS published-data search: applicant, inventor, inventor or applicant. */
const NAME_INDEXES = ['pa', 'in', 'ia'];
/**
 * One quoted value, or one `index any "value"` term on a name index. The
 * quoted-value branch comes first, so a word inside quotes (ti="in any case")
 * is never read as the `in` index.
 */
const NAME_ANY_TERM = new RegExp(`"[^"]*"|\\b(?<index>${NAME_INDEXES.join('|')})\\s+any\\s+(?<value>"[^"]*")`, 'gi');
/**
 * The hint for a CQL query that uses `any` with two or more words on a name
 * index, or undefined when it does not. With one word, `any` and `=` are the
 * same query, so there is nothing to say.
 */
export function nameAnyHint(query) {
    for (const match of query.matchAll(NAME_ANY_TERM)) {
        const index = match.groups?.index;
        const value = match.groups?.value;
        if (!index || !value) {
            continue; // a quoted value, not a name term
        }
        if (value.slice(1, -1).trim().split(/\s+/).length < 2) {
            continue;
        }
        const name = index.toLowerCase();
        return (`${name} any ${value} matches a document that has ANY ONE of these words in the name, ` +
            'so a legal-form word (Inc, Labs, Co, Ltd) matches thousands of companies and `total` is too high. ' +
            `For a name, use ${name}=${value} or ${name} all ${value} (all the words).`);
    }
    return undefined;
}
//# sourceMappingURL=name-any-hint.js.map