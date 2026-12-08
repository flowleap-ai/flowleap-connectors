/** Default rasterization resolution. 150 DPI is sharp enough for patent line drawings. */
export declare const DEFAULT_RASTER_DPI = 150;
/** fit=compact: the long edge of a page is at most this many pixels. */
export declare const COMPACT_MAX_EDGE_PX = 1000;
/** fit=compact: JPEG quality tried against PNG; the smaller encoding wins. */
export declare const COMPACT_JPEG_QUALITY = 70;
export interface RasterizeOptions {
    /** Output resolution in dots per inch (default 150). Not used with fit=compact. */
    dpi?: number;
    /**
     * 'compact' scales the page so its long edge is at most COMPACT_MAX_EDGE_PX
     * (never above the default DPI), renders grayscale, and keeps the smaller
     * of PNG and JPEG.
     */
    fit?: 'compact';
}
/** One rasterized page with its encoding and pixel size. */
export interface RasterizedPage {
    bytes: Buffer;
    format: 'png' | 'jpeg';
    width: number;
    height: number;
}
/**
 * Rasterize the first page of a (typically single-page) PDF buffer.
 *
 * @param pdf - PDF document bytes (EPO returns one page per request via ?Range=N)
 * @param opts - dpi for the default render, or fit='compact'
 * @returns the encoded page with format, width and height
 */
export declare function rasterizePdf(pdf: Buffer, opts?: RasterizeOptions): Promise<RasterizedPage>;
/**
 * Rasterize the first page of a PDF buffer to a PNG buffer (the default render).
 *
 * @param pdf - PDF document bytes
 * @param dpi - Output resolution in dots per inch (default 150)
 * @returns PNG image bytes
 */
export declare function rasterizePdfToPng(pdf: Buffer, dpi?: number): Promise<Buffer>;
//# sourceMappingURL=rasterize.d.ts.map