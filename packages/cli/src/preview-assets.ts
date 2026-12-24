/**
 * The built page of the preview, as the single file of the command carries it: each file of
 * `apps/web/dist-preview` by its path, gzipped and in base64. Empty here: `build.ts` swaps this
 * module for the real one (build.ts, "preview-assets"), so that the source runs without a build.
 */
export const EMBEDDED_PAGE: Record<string, string> = {};
