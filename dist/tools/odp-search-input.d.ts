import type { ODPRangeFilter, ODPSortField } from '../uspto-odp/patent-search.js';
export type Parsed<T> = {
    ok: true;
    value: T;
} | {
    ok: false;
    message: string;
};
export declare const RANGE_FILTERS_FORM: string;
export declare const SORT_FORM = "\"<field> asc|desc\", e.g. \"applicationMetaData.filingDate desc\"";
export declare const FACETS_FORM = "one field path or a comma-separated list, e.g. \"applicationMetaData.applicationTypeLabelName,applicationMetaData.applicationStatusDescriptionText\"";
export declare function parseRangeFilter(value: string): Parsed<ODPRangeFilter>;
export declare function parseSort(value: string): Parsed<ODPSortField>;
export declare function parseFacets(value: string): Parsed<string[]>;
//# sourceMappingURL=odp-search-input.d.ts.map