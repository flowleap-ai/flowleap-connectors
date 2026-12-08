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

import { parseStringPromise } from 'xml2js';
import { z } from 'zod';
import { classifyDpmaRegisteredNumber } from './numbers.js';
import {
	DPMA_RELATION_TYPES,
	type DpmaCitation,
	type DpmaClassification,
	type DpmaDocumentRef,
	type DpmaFailure,
	type DpmaHit,
	type DpmaHitClassification,
	type DpmaHitCounter,
	type DpmaHitList,
	type DpmaIpcClass,
	type DpmaParty,
	type DpmaRegisterEvent,
	type DpmaRegisterRecord,
	type DpmaRelation,
} from './types.js';

/** A text element as xml2js gives it: a string, or `{ _ }` when the element has attributes. */
const text = z.union([z.string(), z.object({ _: z.string().optional() }).transform((node) => node._ ?? '')]).transform((value) => value.trim());

const texts = z.array(text).default([]);

/** The attributes of an element, as xml2js gives them in `$`. */
const attributes = z.record(z.string(), z.string()).optional();

/** The first text of a repeated element, or undefined when it is absent or empty. */
function first(values: readonly string[]): string | undefined {
	const value = values[0];
	return value === undefined || value === '' ? undefined : value;
}

/** The texts of a repeated element without the empty ones. */
function nonEmpty(values: readonly string[]): string[] {
	return values.filter((value) => value !== '');
}

/** A container element that xml2js gives as `''` when it is empty. */
function container<T extends z.ZodType>(schema: T) {
	return z.array(z.union([z.literal('').transform(() => undefined), schema])).default([]);
}

/** The groups of a container without the empty ones. */
function present<T>(groups: readonly (T | undefined)[]): T[] {
	return groups.filter((group): group is T => group !== undefined);
}

/** An object without its undefined fields. */
function compact<T extends Record<string, unknown>>(value: T): T {
	return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** An array, or undefined when it is empty. */
function some<T>(values: readonly T[]): readonly T[] | undefined {
	return values.length === 0 ? undefined : values;
}

// ── Failure answers ──────────────────────────────────────────────────────────

const errorRoot = z.object({
	Error: z.object({ $: z.object({ Message_DE: z.string().optional(), Message_EN: z.string().optional() }) }),
});

const transactionBody = z.array(
	z.object({
		TransactionErrorDetails: z.array(
			z.object({
				TransactionError: z.array(z.object({ TransactionErrorCode: texts, TransactionErrorText: texts })),
			}),
		),
	}),
);

const transactionRoot = z.object({
	Transaction: z.object({
		TradeMarkTransactionBody: transactionBody.optional(),
		PatentTransactionBody: transactionBody.optional(),
		DesignTransactionBody: transactionBody.optional(),
	}),
});

/** `<HitList><ErrorMessage>`: how the search service can answer a query it cannot read. */
const hitListErrorRoot = z.object({ HitList: z.object({ ErrorMessage: z.array(text).min(1) }) });

/** The text of the DPMA when it refuses a value ("invalid input value ''"). */
const INVALID_INPUT = /invalid input value|ungültiger eingabewert/i;
/** The text of the DPMA when it refuses a login ("Authentification failed" is the spelling of the DPMA). */
const AUTH_FAILED = /authentifi(?:c|k)ation\s+failed|authentication\s+failed|authentifizierung\s+fehlgeschlagen/i;
/** The text of the DPMA when a resource does not exist. */
const NOT_FOUND = /^not found$|^nicht gefunden$/i;

/**
 * Read a failure answer of the DPMA. The DPMA sends failures as XML bodies:
 * an `Error` element for a refused login, a refused value, missing permission
 * or a missing resource, and a `Transaction` element for "data not available"
 * (the patent service also puts it inside an element named
 * `TradeMarkTransactionBody`).
 * @returns the failure, or undefined when the body is not a failure answer.
 */
export function failureFromXml(parsed: unknown): DpmaFailure | undefined {
	const error = errorRoot.safeParse(parsed);
	if (error.success) {
		const attributes = error.data.Error.$;
		const message = attributes.Message_EN?.trim() || attributes.Message_DE?.trim();
		if (!message) return undefined;
		if (INVALID_INPUT.test(message)) return { kind: 'bad_input', message };
		if (AUTH_FAILED.test(message)) return { kind: 'auth', message };
		if (NOT_FOUND.test(message)) return { kind: 'not_available', message };
		return { kind: 'upstream', message };
	}
	const transaction = transactionRoot.safeParse(parsed);
	if (transaction.success) {
		const root = transaction.data.Transaction;
		const body = root.TradeMarkTransactionBody ?? root.PatentTransactionBody ?? root.DesignTransactionBody;
		const detail = body?.[0]?.TransactionErrorDetails[0]?.TransactionError[0];
		const message = (detail && first(detail.TransactionErrorText)) ?? 'DPMA gave no data';
		const code = detail && first(detail.TransactionErrorCode);
		if (detail === undefined || /^data not available$/i.test(message)) return { kind: 'not_available', message };
		return { kind: 'upstream', message: code ? `${message} (${code})` : message };
	}
	const hitListError = hitListErrorRoot.safeParse(parsed);
	if (hitListError.success) {
		const message = first(hitListError.data.HitList.ErrorMessage) ?? 'DPMA refused the query';
		return { kind: 'query', message };
	}
	return undefined;
}

// ── The hit list ─────────────────────────────────────────────────────────────

const hitClassification = z.object({ edition: texts, classification: texts });

const hitRecord = z.object({
	'leading-registered-number': texts,
	'registered-number': texts,
	type: texts,
	legalstatus: texts,
	'invention-title': texts,
	'main-classification': z.array(hitClassification).default([]),
	'further-classification': z.array(hitClassification).default([]),
	applicationDate: texts,
	publicationDate: texts,
	registrationDate: texts,
	applicants: container(z.object({ applicant: texts })),
	inventors: container(z.object({ inventor: texts })),
	agent: texts,
});

/** One `Counter` child: a text, or `{ _, $ }` when it carries `maxHitsReched`. */
const counterValue = z.union([
	z.string().transform((value): DpmaHitCounter => ({ text: value.trim(), maxHitsReached: false })),
	z
		.object({ _: z.string().optional(), $: z.object({ maxHitsReched: z.string().optional() }).optional() })
		.transform((node): DpmaHitCounter => ({ text: (node._ ?? '').trim(), maxHitsReached: node.$?.maxHitsReched === 'true' })),
]);

const hitListRoot = z.object({
	PatentHitList: z.union([
		z.literal('').transform(() => ({ $: undefined, PatentHitListRecord: [], Counter: [] })),
		z.object({
			$: z
				.object({
					HitCount: z.string().optional(),
					maxHitsReached: z.string().optional(),
					Message_DE: z.string().optional(),
					Message_EN: z.string().optional(),
				})
				.optional(),
			PatentHitListRecord: z.array(hitRecord).default([]),
			Counter: container(z.object({ DocumentHits: z.array(counterValue).default([]), DatabaseHits: z.array(counterValue).default([]) })),
		}),
	]),
});

function hitClassificationOf(entry: z.infer<typeof hitClassification>): DpmaHitClassification | undefined {
	const symbol = first(entry.classification);
	return symbol === undefined ? undefined : compact({ symbol, edition: first(entry.edition) });
}

function hitOf(record: z.infer<typeof hitRecord>): DpmaHit | undefined {
	const leadingRegisteredNumber = first(record['leading-registered-number']);
	if (leadingRegisteredNumber === undefined) return undefined;
	const main = record['main-classification'][0];
	return {
		leadingRegisteredNumber,
		registeredNumber: first(record['registered-number']) ?? leadingRegisteredNumber,
		type: first(record.type) ?? '',
		legalStatus: first(record.legalstatus) ?? '',
		title: first(record['invention-title']) ?? '',
		applicationDate: first(record.applicationDate),
		publicationDate: first(record.publicationDate),
		registrationDate: first(record.registrationDate),
		applicants: record.applicants.flatMap((group) => group?.applicant ?? []).filter((line) => line !== ''),
		inventors: record.inventors.flatMap((group) => group?.inventor ?? []).filter((line) => line !== ''),
		agent: first(record.agent),
		mainClassification: main && hitClassificationOf(main),
		furtherClassifications: record['further-classification'].map(hitClassificationOf).filter((entry): entry is DpmaHitClassification => entry !== undefined),
		numberClass: classifyDpmaRegisteredNumber(leadingRegisteredNumber),
	};
}

type Parsed<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: DpmaFailure };

function malformed(what: string, error: unknown): Parsed<never> {
	const detail = error instanceof z.ZodError ? error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ') : String(error);
	return { ok: false, error: { kind: 'malformed', message: `The DPMA ${what} does not have the expected fields (${detail})` } };
}

async function xmlOf(body: string): Promise<unknown> {
	return parseStringPromise(body, { explicitArray: true, explicitRoot: true, trim: true });
}

function count(counter: DpmaHitCounter | undefined): number | undefined {
	if (counter === undefined || !/^\d+$/.test(counter.text)) return undefined;
	return Number.parseInt(counter.text, 10);
}

/**
 * Parse the answer of an expert search.
 *
 * A hit list with no hit and a message, and with no `maxHitsReached`, is the
 * answer of the DPMA to a query it cannot read: kind `query`. A hit list with
 * `maxHitsReached="true"` (on the list or on its database counter) is a cut
 * list: `limited`.
 */
export async function parseDpmaHitList(body: string): Promise<Parsed<DpmaHitList>> {
	let parsed: unknown;
	try {
		parsed = await xmlOf(body);
	} catch (error) {
		return malformed('hit list', error);
	}
	const failure = failureFromXml(parsed);
	if (failure) return { ok: false, error: failure };
	const root = hitListRoot.safeParse(parsed);
	if (!root.success) return malformed('hit list', root.error);
	const list = root.data.PatentHitList;
	const attributes = list.$ ?? {};
	const counter = present(list.Counter)[0];
	const documentHitsCounter = counter?.DocumentHits[0];
	const databaseHitsCounter = counter?.DatabaseHits[0];
	const limited = attributes.maxHitsReached === 'true' || databaseHitsCounter?.maxHitsReached === true;
	const hits = list.PatentHitListRecord.map(hitOf).filter((hit): hit is DpmaHit => hit !== undefined);
	const message = attributes.Message_EN ?? attributes.Message_DE;
	if (message !== undefined && !limited && hits.length === 0) {
		return { ok: false, error: INVALID_INPUT.test(message) ? { kind: 'bad_input', message: message.trim() } : { kind: 'query', message } };
	}
	const hitCount = Number.parseInt(attributes.HitCount ?? '', 10);
	return {
		ok: true,
		data: compact({
			hitCount: Number.isFinite(hitCount) ? hitCount : hits.length,
			limited,
			hits,
			documentHits: count(documentHitsCounter),
			databaseHits: count(databaseHitsCounter),
			documentHitsCounter,
			databaseHitsCounter,
			messageDe: attributes.Message_DE,
			messageEn: attributes.Message_EN,
		}),
	};
}

// ── The register record ──────────────────────────────────────────────────────

const documentId = z.object({ country: texts, 'doc-number': texts, kind: texts, date: texts });

/** An element that holds one `document-id`: an application reference, a regional data entry, a related file. */
const documentHolder = z.union([z.literal('').transform(() => ({ 'document-id': [] })), z.object({ 'document-id': z.array(documentId).default([]) })]);
const documentHolders = z.array(documentHolder).default([]);

const sequenced = z.object({ sequence: z.string().optional() }).optional();

const addressbook = z.object({
	text: texts,
	name: texts,
	address: z.array(z.object({ 'address-1': texts, country: texts })).default([]),
});

const structuredParty = z.object({
	$: attributes,
	addressbook: z.array(addressbook).default([]),
});

/** A party list of the register: `<applicants><applicant>…</applicant></applicants>`. */
const partyList = (element: string) => container(z.object({ [element]: z.array(z.union([z.literal(''), structuredParty])).default([]) }));

/** A list of party lines in an event: `<applicants><applicant>line</applicant></applicants>`. */
const lineList = (element: string) => container(z.object({ [element]: texts }));

const ipcClass = z.object({ 'ipc-symbol': texts, 'ipc-version': texts });

const eventData = z.object({
	'type-of-procedure': texts,
	'procedural-status': texts,
	'date-of-procedural-status': texts,
	'publication-info': z
		.array(z.object({ 'issue-number': texts, year: texts, 'publication-date': texts, 'publication-type': texts, part: texts }))
		.default([]),
	'published-documents': container(z.object({ document: texts })),
	'date-last-register-update': texts,
	'ipc-main-class': z.array(ipcClass).default([]),
	'previous-ipc-main-class': z.array(ipcClass).default([]),
	'ipc-secondary-classes': container(z.object({ 'ipc-calls': z.array(ipcClass).default([]) })),
	'previous-ipc-secondary-classes': container(z.object({ 'ipc-calls': z.array(ipcClass).default([]) })),
	applicants: lineList('applicant'),
	'applicants-structured': partyList('applicant'),
	'previous-applicants': lineList('applicant'),
	'previous-applicants-structured': partyList('applicant'),
	inventors: lineList('inventor'),
	'inventors-structured': partyList('inventor'),
	'previous-inventors': lineList('inventor'),
	'previous-inventors-structured': partyList('inventor'),
	representative: texts,
	'representative-structured': partyList('agent'),
	'representative-type': texts,
	'previous-representative': texts,
	'previous-representative-structured': partyList('agent'),
	'previous-representative-type': texts,
	'date-of-capture': texts,
	'third-party-request': texts,
	'bpatg-file-number': texts,
	'suspended-until': texts,
	information: texts,
	'date-of-receipt': texts,
	'basic-patent-file-number': texts,
});

const inventionTitle = z.union([
	z.string().transform((value) => ({ value: value.trim(), lang: undefined as string | undefined })),
	z.object({ _: z.string().optional(), $: attributes }).transform((node) => ({ value: (node._ ?? '').trim(), lang: node.$?.lang })),
]);

const classificationIpcr = z.object({ $: sequenced, text: texts, 'ipc-version-indicator': texts, 'symbol-position': texts });

const patcit = z.object({ $: sequenced, 'document-id': z.array(documentId).default([]), 'relevance-ind': texts });
const nplcit = z.object({ $: sequenced, text: texts, 'relevance-ind': texts });

const relationHolder = container(
	z.object({ relation: container(z.object({ 'parent-doc': documentHolders, 'child-doc': documentHolders })) }),
);

const officeSpecific = z.object({
	'type-of-ip-right': texts,
	status: texts,
	'agent-type': texts,
	'national-filing-data': texts,
	'date-of-first-publication': texts,
	'date-last-register-update': texts,
	'date-of-publication-of-grant': texts,
	'date-pct-national-phase-entry-pat': texts,
	'due-date': texts,
	'due-date-fee': texts,
	'language-of-publication-ep': texts,
	'language-of-publication-wo': texts,
	abstract: texts,
});

const registerRoot = z.object({
	'dpma-patent-document': z.object({
		$: z.object({ 'schema-version': z.string().optional() }).optional(),
		'bibliographic-data': z
			.array(
				z.object({
					'publication-references': container(
						z.object({ 'publication-reference': z.array(z.object({ $: sequenced, 'document-id': z.array(documentId) })).default([]) }),
					),
					'application-reference': z.array(z.object({ 'document-id': z.array(documentId).min(1) })).min(1),
					'invention-title': z.array(inventionTitle).default([]),
					'classifications-ipcr': container(z.object({ 'classification-ipcr': z.array(classificationIpcr).default([]) })),
					'pct-or-regional-publishing-data': documentHolders,
					'pct-or-regional-filing-data': documentHolders,
					'designation-of-states': container(
						z.object({
							'designation-pct': container(
								z.object({ regional: z.array(z.object({ region: z.array(z.object({ country: texts })).default([]), country: texts })).default([]) }),
							),
						}),
					),
					parties: container(
						z.object({
							applicants: partyList('applicant'),
							inventors: partyList('inventor'),
							agents: partyList('agent'),
							'correspondence-address': container(z.object({ addressbook: z.array(addressbook).default([]) })),
						}),
					),
					'priority-claims': container(
						z.object({ 'priority-claim': z.array(z.object({ $: sequenced, country: texts, date: texts, 'doc-number': texts })).default([]) }),
					),
					'office-specific-bib-data': container(officeSpecific),
					'references-cited': container(
						z.object({
							$: z.object({ hash: z.string().optional() }).optional(),
							citation: container(z.object({ patcit: z.array(patcit).default([]), nplcit: z.array(nplcit).default([]) })),
						}),
					),
					'related-documents': container(
						z.object({ 'utility-model-basis': relationHolder, division: relationHolder, addition: relationHolder }),
					),
				}),
			)
			.min(1),
		events: container(z.object({ 'event-data': z.array(eventData).default([]) })),
	}),
});

type Addressbook = z.infer<typeof addressbook>;
type StructuredParty = z.infer<typeof structuredParty>;
type PartyGroup = Record<string, readonly ('' | StructuredParty)[]> | undefined;
type LineGroup = Record<string, readonly string[]> | undefined;

function partyOf(book: Addressbook, attributes?: Record<string, string>): DpmaParty | undefined {
	const party = compact({
		text: first(book.text) ?? first(book.name) ?? '',
		name: first(book.name),
		address: first(book.address[0]?.['address-1'] ?? []),
		country: first(book.address[0]?.country ?? []),
		sequence: attributes?.sequence,
		appType: attributes?.['app-type'],
	});
	return party.text === '' ? undefined : party;
}

function partiesOf(groups: readonly PartyGroup[], element: string): DpmaParty[] {
	return groups
		.flatMap((group) => group?.[element] ?? [])
		.filter((entry): entry is StructuredParty => entry !== '')
		.flatMap((entry) => entry.addressbook.map((book) => partyOf(book, entry.$)))
		.filter((party): party is DpmaParty => party !== undefined);
}

function linesOf(groups: readonly LineGroup[], element: string): string[] {
	return nonEmpty(groups.flatMap((group) => group?.[element] ?? []));
}

function refOf(id: z.infer<typeof documentId> | undefined): DpmaDocumentRef {
	if (id === undefined) return {};
	return compact({ country: first(id.country), number: first(id['doc-number']), date: first(id.date), kind: first(id.kind) });
}

/** The document references of holder elements, in document order. An entry is kept even when some of its fields are absent. */
function refsOf(holders: readonly { 'document-id': z.infer<typeof documentId>[] }[]): DpmaDocumentRef[] {
	return holders.map((holder) => refOf(holder['document-id'][0])).filter((ref) => Object.keys(ref).length > 0);
}

function ipcClassOf(entry: z.infer<typeof ipcClass> | undefined): DpmaIpcClass | undefined {
	const symbol = entry && first(entry['ipc-symbol']);
	return symbol === undefined ? undefined : compact({ symbol, version: first(entry!['ipc-version']) });
}

function ipcClassesOf(groups: readonly ({ 'ipc-calls': z.infer<typeof ipcClass>[] } | undefined)[]): DpmaIpcClass[] {
	return groups
		.flatMap((group) => group?.['ipc-calls'] ?? [])
		.map(ipcClassOf)
		.filter((entry): entry is DpmaIpcClass => entry !== undefined);
}

function eventOf(event: z.infer<typeof eventData>): DpmaRegisterEvent | undefined {
	const status = first(event['procedural-status']);
	if (status === undefined) return undefined;
	const date = first(event['date-of-procedural-status']);
	const publication = event['publication-info'][0];
	const publicationInfo =
		publication &&
		compact({
			issueNumber: first(publication['issue-number']),
			year: first(publication.year),
			date: first(publication['publication-date']),
			type: first(publication['publication-type']),
			part: first(publication.part),
		});
	return compact({
		procedure: first(event['type-of-procedure']) ?? '',
		status,
		date,
		publicationDate: publicationInfo?.date,
		publishedDocuments: event['published-documents'].flatMap((group) => group?.document ?? []).filter((id) => id !== ''),
		publication: publicationInfo && Object.keys(publicationInfo).length > 0 ? publicationInfo : undefined,
		lastRegisterUpdate: first(event['date-last-register-update']),
		ipcMainClass: ipcClassOf(event['ipc-main-class'][0]),
		previousIpcMainClass: ipcClassOf(event['previous-ipc-main-class'][0]),
		ipcSecondaryClasses: some(ipcClassesOf(event['ipc-secondary-classes'])),
		previousIpcSecondaryClasses: some(ipcClassesOf(event['previous-ipc-secondary-classes'])),
		applicants: some(linesOf(event.applicants, 'applicant')),
		applicantParties: some(partiesOf(event['applicants-structured'], 'applicant')),
		previousApplicants: some(linesOf(event['previous-applicants'], 'applicant')),
		previousApplicantParties: some(partiesOf(event['previous-applicants-structured'], 'applicant')),
		inventors: some(linesOf(event.inventors, 'inventor')),
		inventorParties: some(partiesOf(event['inventors-structured'], 'inventor')),
		previousInventors: some(linesOf(event['previous-inventors'], 'inventor')),
		previousInventorParties: some(partiesOf(event['previous-inventors-structured'], 'inventor')),
		representative: first(event.representative),
		representativeParties: some(partiesOf(event['representative-structured'], 'agent')),
		representativeType: first(event['representative-type']),
		previousRepresentative: first(event['previous-representative']),
		previousRepresentativeParties: some(partiesOf(event['previous-representative-structured'], 'agent')),
		previousRepresentativeType: first(event['previous-representative-type']),
		dateOfCapture: first(event['date-of-capture']),
		thirdPartyRequest: first(event['third-party-request']),
		bpatgFileNumber: first(event['bpatg-file-number']),
		suspendedUntil: first(event['suspended-until']),
		information: first(event.information),
		dateOfReceipt: first(event['date-of-receipt']),
		basicPatentFileNumber: first(event['basic-patent-file-number']),
	});
}

type Bibliographic = z.infer<typeof registerRoot>['dpma-patent-document']['bibliographic-data'][number];

function citationsOf(biblio: Bibliographic): { citations: DpmaCitation[]; hash?: string } {
	const groups = present(biblio['references-cited']);
	const citations = groups.flatMap((group) =>
		present(group.citation).flatMap((citation) => [
			...citation.patcit.map((entry): DpmaCitation => {
				const ref = refOf(entry['document-id'][0]);
				return compact({ sequence: entry.$?.sequence, nonPatent: false, country: ref.country, docNumber: ref.number, kind: ref.kind, date: ref.date, relevance: nonEmpty(entry['relevance-ind']) });
			}),
			...citation.nplcit.map((entry): DpmaCitation => compact({ sequence: entry.$?.sequence, nonPatent: true, text: first(entry.text), relevance: nonEmpty(entry['relevance-ind']) })),
		]),
	);
	return { citations, hash: groups[0]?.$?.hash };
}

function relationsOf(biblio: Bibliographic): DpmaRelation[] {
	const groups = present(biblio['related-documents']);
	return DPMA_RELATION_TYPES.flatMap((type) =>
		groups
			.flatMap((group) => present(group[type]))
			.flatMap((holder) => present(holder.relation))
			.map((relation): DpmaRelation => ({ type, parents: refsOf(relation['parent-doc']), children: refsOf(relation['child-doc']) })),
	);
}

function classificationsOf(biblio: Bibliographic): DpmaClassification[] {
	return biblio['classifications-ipcr']
		.flatMap((group) => group?.['classification-ipcr'] ?? [])
		.flatMap((entry) => {
			const symbol = first(entry.text);
			if (symbol === undefined) return [];
			return [compact({ sequence: entry.$?.sequence, symbol, versionIndicator: first(entry['ipc-version-indicator']), symbolPosition: first(entry['symbol-position']) })];
		});
}

/** Parse the answer of `getRegisterInfo`: one register record. */
export async function parseDpmaRegisterRecord(body: string): Promise<Parsed<DpmaRegisterRecord>> {
	let parsed: unknown;
	try {
		parsed = await xmlOf(body);
	} catch (error) {
		return malformed('register record', error);
	}
	const failure = failureFromXml(parsed);
	if (failure) return { ok: false, error: failure };
	const root = registerRoot.safeParse(parsed);
	if (!root.success) return malformed('register record', root.error);
	const document = root.data['dpma-patent-document'];
	const biblio = document['bibliographic-data'][0]!;
	const applicationReferences = refsOf(biblio['application-reference']);
	const application = applicationReferences[0];
	if (application?.number === undefined) return malformed('register record', 'application-reference has no doc-number');
	const parties = present(biblio.parties);
	const office = present(biblio['office-specific-bib-data'])[0];
	const officeField = (name: keyof z.infer<typeof officeSpecific>) => office && first(office[name]);
	const title = biblio['invention-title'][0];
	const classifications = classificationsOf(biblio);
	const { citations, hash } = citationsOf(biblio);
	const correspondenceBook = parties.flatMap((group) => present(group['correspondence-address'])).flatMap((entry) => entry.addressbook)[0];
	return {
		ok: true,
		data: compact({
			schemaVersion: document.$?.['schema-version'],
			applicationNumber: application.number,
			applicationDate: application.date,
			applicationReferences,
			publications: biblio['publication-references']
				.flatMap((group) => group?.['publication-reference'] ?? [])
				.flatMap((reference) => reference['document-id'].map((id) => ({ id, sequence: reference.$?.sequence })))
				.flatMap(({ id, sequence }) => {
					const number = first(id['doc-number']);
					return number === undefined ? [] : [compact({ sequence, country: first(id.country) ?? 'DE', number, kind: first(id.kind), date: first(id.date) })];
				}),
			regionalPublications: refsOf(biblio['pct-or-regional-publishing-data']),
			regionalFilings: refsOf(biblio['pct-or-regional-filing-data']),
			designatedRegions: biblio['designation-of-states']
				.flatMap((group) => present(group?.['designation-pct'] ?? []))
				.flatMap((pct) => pct.regional)
				.flatMap((regional) => {
					const region = first(regional.region[0]?.country ?? []);
					return region === undefined ? [] : [{ region, states: nonEmpty(regional.country) }];
				}),
			title: title?.value || undefined,
			titleLanguage: title?.lang,
			ipRightType: officeField('type-of-ip-right'),
			status: officeField('status'),
			applicants: partiesOf(parties.map((group) => group.applicants[0]), 'applicant'),
			inventors: partiesOf(parties.map((group) => group.inventors[0]), 'inventor'),
			agents: partiesOf(parties.map((group) => group.agents[0]), 'agent'),
			correspondence: correspondenceBook && partyOf(correspondenceBook),
			agentType: officeField('agent-type'),
			priorities: biblio['priority-claims']
				.flatMap((group) => group?.['priority-claim'] ?? [])
				.flatMap((claim) => {
					const country = first(claim.country);
					return country === undefined ? [] : [compact({ sequence: claim.$?.sequence, country, date: first(claim.date), number: first(claim['doc-number']) })];
				}),
			ipc: classifications.map((entry) => entry.symbol),
			classifications,
			nationalFilingDate: officeField('national-filing-data'),
			firstPublicationDate: officeField('date-of-first-publication'),
			grantPublicationDate: officeField('date-of-publication-of-grant'),
			pctNationalPhaseEntryDate: officeField('date-pct-national-phase-entry-pat'),
			dueDate: officeField('due-date'),
			dueDateFee: officeField('due-date-fee'),
			publicationLanguageEp: officeField('language-of-publication-ep'),
			publicationLanguageWo: officeField('language-of-publication-wo'),
			lastRegisterUpdate: officeField('date-last-register-update'),
			abstract: officeField('abstract'),
			events: document.events
				.flatMap((group) => group?.['event-data'] ?? [])
				.map(eventOf)
				.filter((event): event is DpmaRegisterEvent => event !== undefined),
			citations,
			referencesCitedHash: hash,
			relatedDocuments: relationsOf(biblio),
		}),
	};
}

/** Read a failure answer from a raw body. Undefined when the body is not XML or not a failure. */
export async function parseDpmaFailure(body: string): Promise<DpmaFailure | undefined> {
	try {
		return failureFromXml(await xmlOf(body));
	} catch {
		return undefined;
	}
}
