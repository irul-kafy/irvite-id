const UPLOADED_ASSET_RE = /^\/templates\/assets\/[0-9a-f-]{36}\/file$/i;

/**
 * Resolves a template asset src for the public renderer.
 * Uploaded assets (API path) must go through the `/api-proxy` rewrite; the check
 * runs before the bundled-static `/templates/` passthrough, which would match them.
 */
export function resolveTemplateAssetSrc(src?: string): string | undefined {
  if (!src) return undefined;
  if (UPLOADED_ASSET_RE.test(src)) return `/api-proxy${src}`;
  if (src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('/api-proxy/')) return src;
  if (src.startsWith('/templates/')) return src;
  return undefined;
}
