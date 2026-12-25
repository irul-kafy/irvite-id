/** Address of event media: through the API proxy, except files the studio preview already holds. */
export function eventMediaSrc(src: string): string {
  return src.startsWith('blob:') ? src : `/api-proxy${src}`;
}
