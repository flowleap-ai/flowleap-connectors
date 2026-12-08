import { z } from 'zod';
export declare const ocrInputSchema: z.ZodObject<{
    file: z.ZodOptional<z.ZodString>;
    url: z.ZodOptional<z.ZodString>;
    filename: z.ZodOptional<z.ZodString>;
    include_images: z.ZodPreprocess<z.ZodOptional<z.ZodBoolean>, unknown>;
}, z.core.$strip>;
/** Validated OCR input as produced by a successful schema parse. */
export type OcrInput = z.infer<typeof ocrInputSchema>;
//# sourceMappingURL=schema.d.ts.map