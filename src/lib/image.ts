/**
 * Cloudflare R2 image URL helpers.
 *
 * Display photos live in the R2 bucket `gallaryxiao-photos`
 * (account lonqisi@gmail.com), NOT in this git repo — the repo only
 * holds code + markdown metadata, so thousands of photos never hit
 * the GitHub Pages 1 GB site limit.
 *
 * Public base URL (r2.dev development subdomain; swap for a custom
 * domain like images.shellyxiao.com later via PUBLIC_IMAGE_HOST):
 *   https://pub-a6de795a4ab3442a9b5dcf6b86d3a523.r2.dev/<key>
 *
 * Upload flow: `npm run prep` (resize/strip EXIF) then
 * `npm run upload -- <file>` (scripts/upload.mjs, S3-compatible PUT),
 * then put the printed URL (or bare key) in the photo markdown.
 */

const HOST =
  import.meta.env.PUBLIC_IMAGE_HOST ||
  'pub-a6de795a4ab3442a9b5dcf6b86d3a523.r2.dev';

export type ImagePreset = 'display-large' | 'display-medium' | 'thumb-square';

export interface ImageOptions {
  preset?: ImagePreset;
  /** Kept for API compatibility; R2 serves the stored file as-is. */
  format?: 'avif' | 'webp' | 'jpg';
}

/**
 * Build a delivery URL.
 *
 * Accepts either:
 *   - a bare object key (e.g. "red-dress-hill.jpg"), or
 *   - a full https URL (returned unchanged).
 *
 * R2 has no on-the-fly resizing on the r2.dev subdomain, so presets
 * currently return the same stored display file (prep already caps
 * the long edge at 2400px). If a custom domain + Cloudflare Image
 * Resizing is added later, map presets to /cdn-cgi/image/ params here.
 */
export function imageUrl(src: string, _opts: ImageOptions = {}): string {
  if (!src) return src;
  if (/^https?:\/\//i.test(src)) return src;
  return `https://${HOST}/${src.replace(/^\//, '')}`;
}

/** Single stored size for now; keep the signature for Img.astro. */
export function imageSrcset(src: string): string {
  return imageUrl(src);
}
