/**
 * DPMAconnectPlus (the REST interface of the German Patent and Trade Mark
 * Office to DPMAregister): the result types of the patent and utility model
 * service. The data is public register data. The service gives no letters and
 * no non-public files. A register record names the next fee and its due date
 * (`dueDate`, `dueDateFee`); it does not name other time limits.
 *
 * Parts of these types follow the Go client github.com/patent-dev/dpma-connect-plus
 * (MIT licence, Copyright (c) Funktionslust GmbH / patent.dev, read at commit
 * 98bb7f7). The licence text is in THIRD_PARTY_NOTICES.md of this package.
 */
/** The kinds of a `related-documents` relation, in the order of the schema. */
export const DPMA_RELATION_TYPES = ['utility-model-basis', 'division', 'addition'];
/** The period of a register extract. */
export const DPMA_EXTRACT_PERIODS = ['daily', 'weekly', 'monthly', 'yearly'];
/**
 * The weekly downloads of the patent service, each a ZIP of one publication
 * week. The value is the path of the DPMA. Source: the OpenAPI document of the
 * Go client github.com/patent-dev/dpma-connect-plus.
 */
export const DPMA_WEEKLY_PRODUCTS = {
    /** Disclosure documents (A) as full text, ST.36 XML: `pat_vt_a_st36_<YYYYWW>.zip`. */
    disclosureDocumentsXml: 'getOffenlegungsschriften_Volltext_XML',
    /** Patent specifications (B, C) as full text, ST.36 XML: `pat_vt_c_st36_<YYYYWW>.zip`. */
    patentSpecificationsXml: 'getPatentschriften_Volltext_XML',
    /** Utility models (U) as full text, ST.36 XML: `gbm_vt_u_st36_<YYYYWW>.zip`. */
    utilityModelsXml: 'getGebrauchsmuster_Volltext_XML',
    /** European patent specifications (T1 to T5, T8, T9) as full text, ST.36 XML: `pat_vt_t_st36_<YYYYWW>.zip`. */
    europeanPatentSpecificationsXml: 'getEuropaeischePatentschriften_Volltext_XML',
    /** Bibliographic data with legal and procedural status, XML: `pat_pu_xml_<YYYYWW>.zip`. */
    publicationDataXml: 'getPublikationsdaten_XML',
    /** Applicant citations, XML: `pat_cit_<YYYYWW>.zip`. */
    applicantCitationsXml: 'getAnmelderzitate_XML',
    /** Disclosure documents (A) as PDF: `pat_vt_a_pdf_<YYYYWW>.zip`. */
    disclosureDocumentsPdf: 'getOffenlegungsschriften_Komplett_PDF',
    /** Patent specifications (B, C) as PDF: `pat_vt_c_pdf_<YYYYWW>.zip`. */
    patentSpecificationsPdf: 'getPatentschriften_Komplett_PDF',
    /** European patent specifications (T1 to T5, T8, T9) as PDF: `pat_vt_t_pdf_<YYYYWW>.zip`. */
    europeanPatentSpecificationsPdf: 'getEuropaeischePatentschriften_Komplett_PDF',
    /** Utility models (U) as PDF: `gbm_vt_u_pdf_<YYYYWW>.zip`. */
    utilityModelsPdf: 'getGebrauchsmuster_Komplett_PDF',
};
//# sourceMappingURL=types.js.map