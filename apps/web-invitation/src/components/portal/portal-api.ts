import type { ClientOrder } from '../client-orders';

/** One thing a client can fill in, as the design defines it. */
export interface PortalField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'datetime' | 'url' | 'select' | 'repeater';
  required?: boolean;
  maxLength?: number;
  maxItems?: number;
  options?: { label: string; value: string }[];
  fields?: PortalField[];
  urlPolicy?: 'https' | 'google-maps';
}

/** A place in the design for photos or music. */
export interface PortalSlot {
  key: string;
  label: string;
  mediaType: 'PHOTO' | 'VIDEO' | 'AUDIO' | 'THUMBNAIL';
  multiple?: boolean;
  maxItems?: number;
  maxSizeBytes?: number;
}

export type ContentGroupKey = 'mempelai' | 'acara' | 'cerita' | 'galeri' | 'hadiah' | 'teks' | 'musik';

export interface PortalGroup {
  key: ContentGroupKey;
  fields: PortalField[];
  slots: PortalSlot[];
}

export interface PortalMedia {
  id: string;
  slot: string;
  type: PortalSlot['mediaType'];
  order: number;
  src: string;
}

export interface PortalEvent {
  id: string;
  title: string;
  slug: string;
  status: string;
  isLive: boolean;
  isActivated: boolean;
  /** Its active time is over: everything can be read, nothing changed. */
  readOnly: boolean;
  eventDate: string;
  activeUntil: string | null;
  locationDetails: string | null;
  template: { id?: string | null; name: string; themeCode: string; previewImageUrl?: string | null } | null;
  canOpenStudio?: boolean;
  familyScannerEnabled?: boolean;
  designLive: boolean;
  hasDesignDraft?: boolean;
  order: ClientOrder | null;
  content: Record<string, unknown>;
  groups: PortalGroup[];
  media: PortalMedia[];
  /** Files the design has no place for. */
  unusedMedia: string[];
  stats: {
    guests: number;
    yes: number;
    no: number;
    unanswered: number;
    wishes: number;
    attended: number;
    giftNotes?: number;
  };
  checklist: { mempelai: boolean; acara: boolean; desain: boolean; tamu: boolean; aktivasi: boolean };
  activationNeeds: { code: 'DESIGN' | 'NAMES' | 'DATE'; message: string } | null;
  limits: { guests: number | null; media: { PHOTO: number; VIDEO: number; AUDIO: number } | null };
  /** The guests page with its key, or null when it is switched off. */
  managePath: string | null;
  client: { name: string; phone: string | null } | null;
}

export type PortalAnswer<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; signedOut: boolean; status: number; message: string; code?: string };

/** What went wrong in words for the client; the API's own text only when it is meant for them. */
function explain(status: number, message: unknown): string {
  if (status === 401) return 'Sesi Anda sudah berakhir. Masuk lagi untuk melanjutkan.';
  if (status === 413) return 'Berkasnya terlalu besar.';
  if (status === 429) return 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.';
  if (status >= 500) return 'Server sedang bermasalah. Coba lagi sebentar lagi.';
  return typeof message === 'string' && message ? message : 'Isian belum benar. Periksa lagi.';
}

/** Asks the client API about the client's own invitations; `path` starts after /events/. */
export async function sendToPortal<T = unknown>(
  path: string,
  { method = 'GET', body }: { method?: string; body?: unknown } = {},
  request: typeof fetch = fetch,
): Promise<PortalAnswer<T>> {
  const isForm = body instanceof FormData;
  try {
    const res = await request(`/api/client/events${path ? `/${path}` : ''}`, {
      method,
      cache: 'no-store',
      ...(body === undefined || isForm ? {} : { headers: { 'Content-Type': 'application/json' } }),
      ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: data as T };
    return {
      ok: false,
      signedOut: res.status === 401,
      status: res.status,
      message: explain(res.status, data?.message),
      ...(typeof data?.code === 'string' ? { code: data.code } : {}),
    };
  } catch {
    return {
      ok: false,
      signedOut: false,
      status: 0,
      message: 'Tidak terhubung ke server. Periksa internet Anda, lalu coba lagi.',
    };
  }
}
