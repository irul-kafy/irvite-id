export interface BreadcrumbItem {
  label: string;
  /** null bila segmen ini tidak punya halaman sendiri, jadi tampil sebagai teks biasa. */
  href: string | null;
}

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// Segmen dinamis yang hanya punya halaman anak (mis. /edit), tanpa halaman sendiri.
const PAGELESS_PARENTS = [/^\/templates\/[^/]+$/, /^\/events\/[^/]+\/guests\/[^/]+$/];

// Alamat berbahasa Inggris yang di menu punya nama Indonesia.
const LABELS: Record<string, string> = { 'client-accounts': 'Akun Klien' };

export function buildBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const segments = pathname.split('/').filter(Boolean);
  return segments.map((seg, i) => {
    const href = '/' + segments.slice(0, i + 1).join('/');
    const label = UUID_PATTERN.test(seg)
      ? `ID: ${seg.slice(0, 8)}…`
      : (LABELS[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1).replace(/-/g, ' '));
    const isLast = i === segments.length - 1;
    const hasPage = isLast || !PAGELESS_PARENTS.some((pattern) => pattern.test(href));
    return { label, href: hasPage ? href : null };
  });
}
