/*---------------------------------------------------------------------------------------------
 *  Self-describing connector help (F12 08, ADR 0039 decision 5).
 *
 *  Each connector in @flowleap/connectors explains its own query syntax, fields,
 *  rules and limits here so agent skills hold only the attorney method and never
 *  hard-code provider syntax or limits.
 *--------------------------------------------------------------------------------------------*/
import { NPL_PUBLICATION_TYPES } from '../npl-search/index.js';
import { OCR_SUPPORTED_FORMATS } from '../ocr/index.js';
export const OFFICE_HELP_PROVIDERS = [
    'epo_ops',
    'uspto',
    'epo_register',
    'openalex',
    'academic',
    'ocr',
    'index',
];
export const OFFICE_CONNECTOR_HELP = {
    epo_ops: {
        provider: 'epo_ops',
        language: 'EPO OPS CQL',
        summary: 'CQL query language. Combine field=value terms with and/or/not. Quote multi-word values. ' +
            'Three relations join a field to a quoted value: `=`, `all` and `any` (see `relations`). ' +
            'For a name (pa, in, ia) use `=` or `all`, never `any`.',
        relations: {
            '=': 'the value as given, e.g. pa="sonavi labs". The default; use it for a name',
            all: 'ALL the words, in any order, e.g. pa all "sonavi labs". Also correct for a name',
            any: 'ANY ONE of the words, e.g. cpc any "H01M50/20 H01M10/05" (one class or the other). Never use `any` on a ' +
                'name (pa, in, ia): a legal-form word (Inc, Labs, Co, Ltd) matches thousands of companies. Measured on OPS ' +
                '2026-11-22: pa any "sonavi labs" answers 27,132 documents (Altis Labs, Cockroach Labs, …); ' +
                'pa all "sonavi labs" and pa="sonavi labs" answer the 10 documents of Sonavi Labs',
        },
        fields: {
            ti: 'title (wildcards allowed), e.g. ti="battery separator"',
            ab: 'abstract (wildcards allowed)',
            ta: 'title or abstract together (preferred over separate ti/ab; wildcards allowed; matches English text first)',
            txt: 'title, abstract, applicant, inventor (wildcards allowed)',
            pa: 'applicant (wildcards allowed), e.g. pa=siemens or pa="sonavi labs" (not pa any "…")',
            in: 'inventor (wildcards allowed)',
            ia: 'inventor or applicant',
            pn: 'publication number (no wildcards), e.g. pn=EP1000000',
            ap: 'application number (no wildcards)',
            pr: 'priority number (no wildcards)',
            pd: 'publication date (no wildcards), e.g. pd<20230810, pd>=2020, pd within "2020 2024"',
            ic: 'IPC class (no wildcards), e.g. ic=H01M',
            cpc: 'CPC class (no wildcards), e.g. cpc=H01M50/20',
            cl: 'all classifications (IPC or CPC; no wildcards)',
            ct: 'cited document for forward citations (no wildcards), e.g. ct=EP1234567',
        },
        rules: [
            'Write AND, OR and NOT in capitals or lower case, and quote multi-word phrases.',
            'Repeat the field name inside parentheses: write (ta="glass ceramic" OR ta="glass-ceramic"), never ta=(a OR b).',
            'Do not use wildcards on ic, cpc, cl, pn, ap, pr, pd or ct.',
            'Use at least 3 characters per keyword term (write ti=ultraviolet, not ti=uv).',
            'Probe counts with range="1-1" and details=false before hydrating pages.',
            'Compare hits by patent family with get_family: OPS returns one publication per family, which may be a CA, WO or JP member.',
            'For EP search-report citations in get_bibliography, read the A3 publication when the search report was published separately; an EP B1 has no search-report citations.',
        ],
        limits: [
            'Keep queries to about 10 terms or fewer: longer queries return an OPS syntax or complexity error.',
            'Results come newest first, not by relevance: older prior art sits on later pages.',
            'At most 100 results per page (range="1-100", "101-200", ...); narrow queries over about 300 hits before reading.',
            'Text tier (get_claims and get_description) serves EP and WO full text; US claims are served only when the host configures US full text, and US descriptions are not served.',
            'Requires an EPO OPS key (epoOps credential) and follows OPS throttle buckets.',
        ],
        examples: [
            'ti="solid state battery" and pa=toyota',
            'cpc=H01M50/20 and pd within "2019 2024"',
            '(ta=perovskite and ta="solar cell") not pa=oxford',
            'cpc=F15B7/006 AND cpc=F15B2211/7053 AND pd<20230810',
        ],
    },
    epo_register: {
        provider: 'epo_register',
        language: 'EPO OPS Register CQL (search_register)',
        summary: 'CQL over the EP Register (EP applications only). The one grammar with an EP representative index. ' +
            'Combine field=value terms with and/or/not. Quote multi-word values. The role indexes (re, op, ia, pa, in) ' +
            'match one role each; `nm` matches a name in any role, so a 0 on a role index is not "absent from the ' +
            'register". Indexes verified against OPS ' +
            '2026-10-11 (nm 2026-10-15); `ag`, `rep`, `ab`, `cpc`, `st`, `ps`, `fd`, `ctr` are NOT register indexes (OPS answers ' +
            'SERVER.DomainAccess): the representative index is `re`, nothing else. The US attorney of record is a ' +
            'different index on a different provider: uspto `recordAttorney.attorneyBag.lastName`.',
        fields: {
            re: 'professional representative (agent) of record, e.g. re=Kreuels',
            op: 'opponent, e.g. op=Siemens',
            ia: 'inventor or applicant',
            pa: 'applicant',
            in: 'inventor',
            nm: 'name in any role (applicant, inventor, representative, opponent), e.g. nm=Boniberger. Use it when a ' +
                'role index (re/op/ia/pa/in) answers 0, to find which role the person holds: re=Boniberger 0, ' +
                'op=Boniberger 3, nm=Boniberger 5 (live 2026-10-15). Names are stored surname-first: use the surname ' +
                'alone, or nm="Surname, First"; nm="First Last" finds nothing',
            ti: 'title',
            pn: 'EP publication number, e.g. pn=EP1000000',
            ap: 'EP application number, e.g. ap=EP25183540',
            pr: 'priority number or country, e.g. pr=DE',
            pd: 'publication date, e.g. pd>=20200101',
            ic: 'IPC class, e.g. ic=G01M',
        },
        rules: [
            'Write names surname-first: use the surname alone or nm="Surname, First".',
            'When a role index (re, op, pa, in, ia) returns 0, retry with nm= before concluding no records exist.',
            'Do not use published-data-only indexes such as ab, cpc, ag, rep, st, ps, fd or ctr.',
        ],
        limits: [
            'EP applications only.',
            'At most 100 rows per page (range="start-end"); total count is capped at 10,000.',
            'Broad register queries can time out because OPS builds a full register record per returned row: ask for a smaller range (e.g. "1-5") or add pa=, pd>= or ic= filters.',
            'Requires an EPO OPS key (epoOps credential).',
        ],
        examples: ['re=Kreuels', 're="Kreuels" and ia=Syntegon', 'op=Siemens and pd>=20200101', 'nm=Boniberger'],
    },
    uspto: {
        provider: 'uspto',
        language: 'USPTO ODP Lucene',
        summary: 'Lucene syntax over application metadata fields. Combine with AND/OR/NOT; ranges use [a TO b]. ' +
            'ODP answers 0 hits, not an error, for a field path it does not index, so use only the paths ' +
            'listed here (each probed live with a known-positive value, 2026-10-12): a 0 on an unlisted path ' +
            'means the path is wrong, not that nothing matches. `applicationMetaData.firstNamedApplicant` and ' +
            '`recordAttorney.attorneyBag.attorneyName` are NOT paths.',
        fields: {
            'applicationMetaData.inventionTitle': 'title text (the only free-text field; ODP does not index abstract or claims)',
            'applicationMetaData.firstApplicantName': 'first-named applicant, e.g. "Syntegon Technology GmbH" or Syntegon*',
            'applicationMetaData.applicantBag.applicantNameText': 'any applicant, not only the first-named (for "Robert Bosch GmbH" it adds 651 records where Bosch is a co-applicant)',
            'applicationMetaData.inventorBag.inventorNameText': 'any inventor',
            'applicationMetaData.firstInventorName': 'first-named inventor only',
            'recordAttorney.attorneyBag.lastName': 'attorney or agent of record, last name. This is the USPTO-registered practitioner, so a non-US ' +
                'representative of the same family (an EP agent) is not expected here; search_register answers the EP side',
            'recordAttorney.attorneyBag.firstName': 'attorney or agent of record, first name',
            'recordAttorney.attorneyBag.registrationNumber': 'attorney or agent of record, USPTO registration number',
            'applicationMetaData.filingDate': 'filing date, e.g. [2020-01-01 TO 2024-12-31]',
            'applicationMetaData.applicationStatusDescriptionText': 'status, e.g. "Patented Case"',
            'applicationMetaData.customerNumber': 'USPTO customer number',
            applicationNumberText: 'application number',
            'applicationMetaData.patentNumber': 'granted patent number',
        },
        rules: [
            'Use terms that can appear in an invention title because applicationMetaData.inventionTitle is the only free-text field.',
            'Filter date ranges with range_filters ("<field> <YYYY-MM-DD> <YYYY-MM-DD>"), e.g. "applicationMetaData.filingDate 1900-01-01 2008-04-16".',
            'Probe counts with limit=1 and read count before paging with limit and offset.',
            'When a query with a cpcClassificationBag filter returns 0, retry once without that filter, then run a title recall pass on the core device noun.',
            'For search_enriched_citations, format cited_document with spaces between country, number and kind code (e.g. "US 20150284881 A1"); the compact form returns 0.',
            'Pass enrich=["abstract","claims","family","legal","ipc"] on search_patents to attach EPO data to granted US hits.',
        ],
        limits: [
            'US applications and grants only (metadata and title search; no abstract or claim text search).',
            'search_patents pagination: limit 1 to 100 (default 25), offset >= 0.',
            'search_office_action_citations and search_enriched_citations pagination: size 1 to 1000 (default 100), offset >= 0.',
            'Requires a USPTO ODP API key (usptoOdp credential) with request spacing (60 requests/min).',
        ],
        examples: [
            'applicationMetaData.inventionTitle:"machine learning" AND applicationMetaData.filingDate:[2022-01-01 TO 2024-12-31]',
            'applicationMetaData.firstApplicantName:"International Business Machines"',
            'recordAttorney.attorneyBag.lastName:Laff AND applicationMetaData.applicationStatusDescriptionText:"Patented Case"',
        ],
    },
    openalex: {
        provider: 'openalex',
        language: 'OpenAlex scholarly search (search_npl and get_npl_work)',
        summary: 'Plain-text scholarly search across 250M+ non-patent literature works via OpenAlex (search_npl) ' +
            'and exact resolution of cited NPL strings, DOIs or OpenAlex work IDs (get_npl_work). No API key required.',
        fields: {
            query: 'plain technical keywords in paper wording',
            'filter.from_year': 'inclusive earliest publication year (integer, 1000-9999)',
            'filter.to_year': 'inclusive latest publication year (integer, 1000-9999)',
            'filter.open_access': 'boolean; true restricts to open-access works',
            'filter.type': `publication type: ${NPL_PUBLICATION_TYPES.join(', ')}`,
            reference: 'for get_npl_work: a DOI, an OpenAlex work id (W…), or a cited-NPL string as printed',
        },
        rules: [
            'Use paper wording for search_npl and run separate variants for distinct essential features.',
            'Year filters are coarse: verify each candidate publication date against the exact priority or filing date.',
            'Resolve examiner-cited papers with get_npl_work or get_bibliography(resolve_npl=true) instead of keyword searching.',
            'Treat only status="matched" as a confirmed citation match; for "candidates", report uncertainty and do not pick one.',
        ],
        limits: [
            'search_npl returns at most 50 results per page (default 25); paginate with page (1-based).',
            'Standards, product manuals and web pages are often absent from OpenAlex (status="not_found").',
            'Requires no credential (access="none").',
        ],
        examples: [
            'search_npl({ query: "solid state sulfide electrolyte", limit: 25, filter: { to_year: 2023, type: "journal-article" } })',
            'get_npl_work({ reference: "10.1038/s41560-020-00748-8" })',
        ],
    },
    academic: {
        provider: 'academic',
        language: 'Academic literature search (Semantic Scholar and arXiv via search_academic)',
        summary: 'Interleaved relevance search across Semantic Scholar and arXiv with deduplication by DOI, arXiv id or title. ' +
            'Useful as a second non-patent literature pass for preprints, computing and physics.',
        fields: {
            query: 'plain-text search query for academic papers',
            sources: 'array of "semantic-scholar" and/or "arxiv" (default: both)',
            max_results: 'maximum merged papers to return (1 to 100, default 10)',
            'filter.from_year': 'inclusive earliest publication year',
            'filter.to_year': 'inclusive latest publication year',
        },
        rules: [
            'Inspect the sources[] array in every answer: status "rate_limited" or "error" marks a source gap, not zero literature.',
            'Deduplicate papers against search_npl results by DOI or title.',
            'Check exact publication dates against the critical date because year filters are coarse.',
        ],
        limits: [
            'At most 100 results per call (default 10).',
            'Semantic Scholar can rate-limit requests without a key; arXiv remains available when Semantic Scholar is rate-limited.',
            'A call fails only when every requested source fails.',
        ],
        examples: [
            'search_academic({ query: "optical position encoder scale", sources: ["semantic-scholar", "arxiv"], max_results: 25, filter: { to_year: 2023 } })',
        ],
    },
    ocr: {
        provider: 'ocr',
        language: 'Mistral Document AI OCR (ocr tool)',
        summary: 'Extracts markdown text (and optional base64 images) from a scanned or native PDF, image or office document. ' +
            'Supply exactly one source: base64 `file` with `filename`, or a public `url`.',
        fields: {
            file: 'base64-encoded document bytes (requires filename so the format can be inferred)',
            filename: 'file name with a supported extension when supplying file',
            url: 'publicly reachable document URL (alternative to file)',
            include_images: 'boolean (default false); set true to return extracted page images as base64',
        },
        rules: [
            'Supply either file + filename or url, never both and never neither.',
            'Keep include_images=false unless figure inspection is needed, to keep answers small.',
        ],
        limits: [
            `Supported extensions: ${OCR_SUPPORTED_FORMATS.join(', ').toUpperCase()}.`,
            'Results are cached for 24 hours.',
            'Requires a Mistral API key (mistral credential); returns 503 when not configured.',
        ],
        examples: [
            'ocr({ file: "<base64>", filename: "office-action.pdf" })',
            'ocr({ url: "https://example.org/patent-figure.pdf", include_images: true })',
        ],
    },
    index: {
        provider: 'index',
        language: 'FlowLeap Publication Index (search_patents provider="index")',
        summary: 'Plain-word discovery search across worldwide patent publications (English titles and abstracts) in one quarterly edition, ' +
            'available only when the host enables publicationIndex.',
        fields: {
            query: 'plain words with "quoted phrases", OR, -exclusion, or "*" when using filters only',
            cpc: 'CPC subclass, main group or symbol filter',
            applicant: 'applicant name filter',
            inventor: 'inventor name filter',
            office: 'two-letter publication office code',
            kind: 'publication kind code',
            from: 'earliest publication date (YYYY-MM-DD)',
            to: 'latest publication date (YYYY-MM-DD)',
            sort: '"relevance" (default) or "date" (newest first)',
            range: 'result range "start-end", max 100 per page',
        },
        rules: [
            'Send provider="index" explicitly because the default provider on search_patents is "epo_ops".',
            'Use provider="epo_ops" for publications newer than the returned asOf edition date, CQL field precision, or exact family checks.',
        ],
        limits: [
            'Available only on hosts that configure publicationIndex (returns not configured otherwise).',
            'Quarterly snapshot: coverage ends at the asOf date reported in the response.',
            'At most 100 results per page (range="start-end"); requires no office API key.',
        ],
        examples: [
            'search_patents({ provider: "index", query: "conductor terminal spring clamp", cpc: "H01R", to: "2024-01-01", range: "1-25" })',
        ],
    },
};
/** Returns the self-describing syntax and limits for one office connector provider. */
export function connectorHelp(provider) {
    return OFFICE_CONNECTOR_HELP[provider];
}
//# sourceMappingURL=connector-help.js.map