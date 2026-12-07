# DPMAconnectPlus recorded answers

These files are answers of the live DPMAconnectPlus service (`DPMAregisterPatService`). FlowLeap did not record them: FlowLeap has no DPMAconnectPlus contract on 2026-11-16.

## Source

- Repository: <https://github.com/patent-dev/dpma-connect-plus> (Go client, MIT licence, Funktionslust GmbH / patent.dev).
- Commits: `bc95566862af51453d9b25b00b8e5543bcf6112c` for the first eight files, `98bb7f7d28765d256baa6cc94a810244d2d97ce6` for the others (see the column "Commit").
- The licence text of that repository is in `LICENSE.patent-dev`.
- The content of each answer is public register data of the Deutsches Patent- und Markenamt (DPMA).

| File here | File in the repository | Commit | The call |
|---|---|---|---|
| `patent_info.xml` | `testdata/patent_info.xml` | `bc95566` | `getRegisterInfo` of DE 100 27 360 |
| `patent_search.xml` | `testdata/patent_search.xml` | `bc95566` | `search/TI=Elektrofahrzeug`, cut to 4 hits by the repository |
| `patent_search_limited.xml` | `testdata/patent_search_limited.xml` | `bc95566` | a search that the DPMA cut at the hit limit |
| `patent_search_empty.xml` | `testdata/patent_search_empty.xml` | `bc95566` | a search with no hit |
| `patent_search_error.xml` | `testdata/patent_search_error.xml` | `bc95566` | a search with a query that the DPMA cannot read |
| `auth_error.xml` | `testdata/auth_error.xml` | `bc95566` | a call with a refused login |
| `data_not_available.xml` | `testdata/data_not_available.xml` | `bc95566` | a weekly package for a week with no data |
| `version.txt` | `demo/examples/get_version_patent/response.txt` | `bc95566` | `version` |
| `patent_info_dd.xml` | `testdata/patent_info_dd.xml` | `98bb7f7` | `getRegisterInfo` of a GDR patent, DD 136 869 |
| `patent_info_de_pct_national.xml` | `testdata/patent_info_de_pct_national.xml` | `98bb7f7` | `getRegisterInfo` of a DE national phase of a PCT application, DE 11 2019 001 234 |
| `patent_info_de_related_documents.xml` | `testdata/patent_info_de_related_documents.xml` | `98bb7f7` | `getRegisterInfo` of DE 10 2019 003 253, with citations, a utility-model basis, a division and changes of applicant and representative |
| `patent_info_ep_application.xml` | `testdata/patent_info_ep_application.xml` | `98bb7f7` | `getRegisterInfo/E247834666`, a pending EP application |
| `patent_info_ep_granted.xml` | `testdata/patent_info_ep_granted.xml` | `98bb7f7` | `getRegisterInfo` of a granted EP validated in DE, with the next fee and its due date |
| `patent_info_invalid_input.xml` | `testdata/patent_info_invalid_input.xml` | `98bb7f7` | `getRegisterInfo` with a value that the DPMA refused |
| `patent_info_pct.xml` | `testdata/patent_info_pct.xml` | `98bb7f7` | `getRegisterInfo/CN2019089592`, a PCT application before the DE phase |
| `patent_search_ep.xml` | `testdata/patent_search_ep.xml` | `98bb7f7` | `search/PN=EP4780303A1` |
| `patent_search_pct.xml` | `testdata/patent_search_pct.xml` | `98bb7f7` | `search/PN=WO2020001234A1` |
| `patent_search_invalid_input.xml` | `testdata/patent_search_invalid_input.xml` | `98bb7f7` | `search/PN=E247834666`, a value that the DPMA refused |

## The schema

`DE-PATGBM-RegisterExt.xsd` is the XML schema of a register record (version 0.18 of 20.08.2025). Its author is the Deutsches Patent- und Markenamt (DPMA). The file is a byte copy of `resources/DE-PATGBM-RegisterExt.xsd` of the repository above at commit `98bb7f7`. The tests use it to check that each element of a recorded record is an element of the schema. The DPMA PDFs in `resources/` of that repository are not copied here.

These files and the schema are test data. `package.json` excludes `dist/**/__fixtures__` from the package, so they are never published.

The files are byte copies, with one exception: the line ends of `data_not_available.xml` are LF, not CRLF as recorded, so that a repository that stores text with LF line ends keeps the same bytes. Do not edit them.

## Limits

- The repository does not record the HTTP status of each answer. The client reads the body first and then the status, so it does not depend on the status of a failure answer.
- `patent_search.xml` has `HitCount="4"` and a counter of 3923 hits, because the repository cut the list. A live answer has all hits up to the limit.
- The schema of the hit list (`PatentHitList.xsd`) is not public. These files are the only source of its shape.

## After the contract

Record the same calls with the FlowLeap access, replace these files, and remove `LICENSE.patent-dev` and this source section. Keep `THIRD_PARTY_NOTICES.md` of the package: the client contains code ported from the same repository.
