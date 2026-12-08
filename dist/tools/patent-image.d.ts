import { z } from 'zod';
import type { FiguresResponse } from '../ops/types.js';
import type { ToolContext } from './definition.js';
/** Same cap the /v1/ops/figures route enforces. */
export declare const MAX_FIGURE_PAGES = 20;
/**
 * fit=compact: the most base64 characters one response carries across all
 * pages. Pages are added in request order while they fit; the first page is
 * always returned, even when it alone is over the budget.
 */
export declare const FIGURE_BUDGET_CHARS = 60000;
/**
 * The image-fetching parameters added to the tool's patent_number input.
 * Spread into the tool schema via patentNumberInput.extend(...).
 */
export declare const figureImageParams: {
    include_images: z.ZodPreprocess<z.ZodDefault<z.ZodBoolean>, unknown>;
    pages: z.ZodOptional<z.ZodArray<z.ZodPreprocess<z.ZodNumber, unknown>>>;
    format: z.ZodDefault<z.ZodEnum<{
        png: "png";
        tiff: "tiff";
        pdf: "pdf";
    }>>;
    render: z.ZodOptional<z.ZodEnum<{
        png: "png";
    }>>;
    fit: z.ZodOptional<z.ZodEnum<{
        compact: "compact";
    }>>;
};
export interface GetPatentImageInput {
    patent_number: string;
    include_images: boolean;
    pages?: number[];
    format: 'png' | 'tiff' | 'pdf';
    render?: 'png';
    fit?: 'compact';
}
/**
 * The metadata response shape (include_images=false): the image-inquiry data
 * with totalFigures/drawingStartPage lifted to the top level (from the
 * best-matching format entry) and the internal EPO formats[].link removed.
 */
export interface FigureMetadataResponse {
    docId: string;
    /** Page count of the best-matching format entry; null when EPO reports no formats. */
    totalFigures: number | null;
    /** 1-based page where the DRAWINGS section starts; null when EPO does not report it. */
    drawingStartPage: number | null;
    /**
     * The drawing pages — what an images call should ask for: drawingStartPage
     * up to the page before the next section (an A1 has the search report
     * after the drawings), or to the last page when no section follows. Empty
     * when EPO does not report drawingStartPage (#589).
     */
    drawingPages: number[];
    /**
     * Every document section of the best-matching format by name with its
     * 1-based start page, e.g. { DESCRIPTION: 2, CLAIMS: 7, DRAWINGS: 9,
     * SEARCH_REPORT: 11 }. Empty when EPO reports none.
     */
    sections: Record<string, number>;
    formats: Array<{
        format: string;
        pages: number;
        availableFormats?: string[];
        drawingStartPage?: number;
        sections?: Record<string, number>;
    }>;
}
/**
 * The get_patent_image handler body. Metadata-only calls (include_images
 * false) return FigureMetadataResponse. With include_images, returns the
 * FiguresResponse shape with base64 page data. Both shapes carry
 * totalFigures and drawingStartPage at the top level.
 */
export declare function runGetPatentImage(input: GetPatentImageInput, ctx: ToolContext): Promise<FigureMetadataResponse | FiguresResponse>;
//# sourceMappingURL=patent-image.d.ts.map