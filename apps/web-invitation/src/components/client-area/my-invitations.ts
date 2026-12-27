import { orderStatusLabel, type ClientOrder } from '../client-orders';

export interface ClientEventItem {
  id: string;
  title: string;
  slug: string;
  status: string;
  isLive: boolean;
  eventDate: string;
  activeUntil: string | null;
  templateName: string | null;
  hasStudioDesign?: boolean;
  canOpenStudio?: boolean;
  /** The guests page with its key, or null when it is switched off. */
  managePath: string | null;
  order: ClientOrder | null;
}

export interface ClientDraftItem {
  id: string;
  templateSlug: string;
  title: string;
  themeCode: string;
  updatedAt: string;
}

export type MyInvitations =
  | {
      phase: 'ready';
      events: ClientEventItem[];
      orphanOrders: ClientOrder[];
      /** Null when only the drafts could not be loaded. */
      drafts: ClientDraftItem[] | null;
    }
  | { phase: 'signed-out' }
  | { phase: 'failed' };

export interface InvitationStatus {
  label: string;
  tone: 'live' | 'wait' | 'off';
}

export function invitationStatus({
  status,
  isLive,
  order,
}: Pick<ClientEventItem, 'status' | 'isLive' | 'order'>): InvitationStatus {
  if (isLive) return { label: 'Undangan aktif', tone: 'live' };
  if (status === 'PUBLISHED') return { label: 'Masa aktif habis', tone: 'off' };
  if (status === 'ARCHIVED') return { label: 'Diarsipkan', tone: 'off' };
  if (!order) return { label: 'Belum aktif', tone: 'wait' };
  if (order.status === 'CANCELLED') return { label: orderStatusLabel(order.status), tone: 'off' };
  // Finished on paper, but the page is not published: the team is still on it.
  if (order.status === 'LIVE' || order.status === 'COMPLETED') {
    return { label: orderStatusLabel('IN_PROGRESS'), tone: 'wait' };
  }
  return { label: orderStatusLabel(order.status), tone: 'wait' };
}

export function draftHref(draft: Pick<ClientDraftItem, 'id' | 'templateSlug'>): string {
  const page = draft.templateSlug.startsWith('custom-')
    ? `/templates/custom/${draft.templateSlug.slice('custom-'.length)}`
    : `/templates/${draft.templateSlug}/demo`;
  return `${page}?customize=1&draft=${encodeURIComponent(draft.id)}`;
}

/** Event days are Indonesian days, whatever clock the phone uses. */
export const longDate = (value: string): string =>
  new Date(value).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

export async function loadMyInvitations(request: typeof fetch = fetch): Promise<MyInvitations> {
  const get = (path: string) => request(path, { cache: 'no-store' });
  try {
    const [res, drafts] = await Promise.all([
      get('/api/client/events'),
      get('/api/client-auth/drafts')
        .then(async (answer) => (answer.ok ? ((await answer.json()) as unknown) : null))
        .catch(() => null),
    ]);
    if (res.status === 401) return { phase: 'signed-out' };
    if (!res.ok) return { phase: 'failed' };
    const data = await res.json();
    if (!Array.isArray(data?.events) || !Array.isArray(data?.orphanOrders)) return { phase: 'failed' };
    return {
      phase: 'ready',
      events: data.events,
      orphanOrders: data.orphanOrders,
      drafts: Array.isArray(drafts) ? drafts : null,
    };
  } catch {
    return { phase: 'failed' };
  }
}
