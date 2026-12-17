/**
 * The parser of an INPI search answer (`POST …/brevets/search`).
 *
 * INPI's guide does not show this answer. The shape read here,
 * `<response><count/><results><result documentId><field name><value/>`,
 * follows a third party's observation (inpi-patent-harvester, MIT) and is the
 * shape that FlowLeap's INPI double serves. It is not an INPI contract: it is
 * checked against INPI with a real account, after C1.
 */
import { checkSyntheticMark, SYNTHETIC_ATTRIBUTE, type InpiExpectation } from './mark.js';
import type { InpiParseResult, InpiSearchHit, InpiSearchPage } from './types.js';
import { attribute, child, children, readXml, text } from './xml.js';

/** Parse one page of hits. One refused hit refuses the whole page: no hit is returned. */
export async function parseInpiSearch(xml: string, options: { expect: InpiExpectation }): Promise<InpiParseResult<InpiSearchPage>> {
	const root = await readXml(xml);
	const count = Number(text(child(root ?? undefined, 'count')) ?? Number.NaN);
	if (!root || root['#name'] !== 'response' || !Number.isSafeInteger(count) || count < 0) {
		return { ok: false, error: { kind: 'malformed', message: 'The answer is not an INPI search answer.' } };
	}
	const hits: InpiSearchHit[] = [];
	for (const result of children(child(root, 'results'), 'result')) {
		const documentId = attribute(result, 'documentId');
		if (!documentId) return { ok: false, error: { kind: 'malformed', message: 'A hit of the search has no documentId.' } };
		const mark = checkSyntheticMark(attribute(result, SYNTHETIC_ATTRIBUTE), options.expect, 'a hit of the search');
		if (!mark.ok) return mark;
		const fields: Record<string, string[]> = {};
		for (const field of children(result, 'field')) {
			const name = attribute(field, 'name');
			if (!name) continue;
			fields[name] = [...(fields[name] ?? []), ...children(field, 'value').map(text).filter((value): value is string => value !== null)];
		}
		hits.push({ documentId, synthetic: mark.synthetic, fields });
	}
	return { ok: true, data: { count, hits } };
}
