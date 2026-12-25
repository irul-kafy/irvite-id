/** The catalog picture of a studio template, through the admin's own file route. */
export function getImportedPreviewSrc(previewImageUrl?: string | null): string | null {
  if (!previewImageUrl) return null;
  const match = previewImageUrl.match(/^\/templates\/assets\/([0-9a-f-]{36})\/file$/i);
  if (match) return `/api/template-assets/${match[1]}`;
  return previewImageUrl;
}
