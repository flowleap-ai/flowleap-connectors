/**
 * CSV Generation Utilities for EPO OPS Patent Data
 *
 * Converts EPO bibliographic data to CSV format for export.
 */
import type { BiblioData } from './types.js';
/**
 * Options for CSV generation
 */
export interface EPOCSVOptions {
    /** Field delimiter (default: comma) */
    delimiter?: string;
}
/**
 * Convert EPO bibliographic data to CSV string
 *
 * @param items - Map of docId to BiblioData
 * @param options - CSV generation options
 * @returns CSV string
 */
export declare function epoBiblioToCSV(items: Record<string, BiblioData>, options?: EPOCSVOptions): string;
/**
 * Generate filename for EPO CSV export
 *
 * @param prefix - Filename prefix (default: 'epo_patents')
 * @returns Filename with date stamp
 */
export declare function generateEPOCSVFilename(prefix?: string): string;
//# sourceMappingURL=csv.d.ts.map