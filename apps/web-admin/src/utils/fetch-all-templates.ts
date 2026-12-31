const MAX_TEMPLATE_PAGES = 20;
const PAGE_SIZE = 100;

interface TemplatesPageResponse<T> {
  data?: T[];
  meta?: {
    lastPage?: number;
  };
}

/**
 * Fetches every page of /api/templates (up to MAX_TEMPLATE_PAGES * 100 items)
 * and deduplicates rows by id when present.
 */
export async function fetchAllTemplates<T extends { id?: string }>(
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<T[]> {
  const fetchPage = async (page: number): Promise<TemplatesPageResponse<T>> => {
    const res = await fetchImpl(`/api/templates?page=${page}&limit=${PAGE_SIZE}`, {
      cache: 'no-store',
      signal,
    });
    if (!res.ok) {
      throw new Error(`GET templates answered ${res.status}`);
    }
    return (await res.json()) as TemplatesPageResponse<T>;
  };

  const first = await fetchPage(1);
  const collected: T[] = Array.isArray(first.data) ? [...first.data] : [];
  const rawLastPage = Number(first.meta?.lastPage ?? 1);
  const lastPage = Number.isFinite(rawLastPage)
    ? Math.min(MAX_TEMPLATE_PAGES, Math.max(1, Math.floor(rawLastPage)))
    : 1;

  for (let page = 2; page <= lastPage; page += 1) {
    const next = await fetchPage(page);
    if (Array.isArray(next.data)) {
      collected.push(...next.data);
    }
  }

  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of collected) {
    if (item && typeof item.id === 'string') {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    unique.push(item);
  }
  return unique;
}
