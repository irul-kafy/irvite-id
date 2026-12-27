/** Address of event media: through the API proxy, except blob/client/proxied URLs. */
export function eventMediaSrc(src: string): string {
  return src.startsWith('blob:') || src.startsWith('/api/client/') || src.startsWith('/api-proxy/')
    ? src
    : `/api-proxy${src}`;
}
