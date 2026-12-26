import { normalizeWhatsAppPhone } from '@/utils/whatsapp-share';

export interface ClientContact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

export interface ClientAccountItem extends ClientContact {
  isActive: boolean;
  /** False for an account that only signs in through Google. */
  hasPassword: boolean;
  eventCount: number;
  createdAt: string;
}

export interface ClientAccountDetail extends ClientAccountItem {
  events: { id: string; title: string; status: string; eventDate: string; referenceCode: string | null }[];
}

export interface ClientAccountPage {
  data: ClientAccountItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface StaleDraft {
  id: string;
  title: string;
  updatedAt: string;
  clientAccount: Pick<ClientContact, 'id' | 'name' | 'phone'>;
}

export const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

export const contactLine = ({ phone, email }: Pick<ClientContact, 'phone' | 'email'>): string =>
  [phone && `+${phone}`, email].filter(Boolean).join(' · ') || 'Tanpa kontak';

/** After the # the token stays in the client's browser: no server or log ever sees it. */
export const buildPasswordResetUrl = (origin: string, token: string): string =>
  `${origin}/atur-ulang-sandi#token=${token}`;

function whatsAppTo(phone: string | null, lines: string[]): string | null {
  const target = normalizeWhatsAppPhone(phone);
  return target ? `https://wa.me/${target}?text=${encodeURIComponent(lines.join('\n'))}` : null;
}

export const buildStaleDraftWhatsApp = (phone: string | null, name: string, title: string): string | null =>
  whatsAppTo(phone, [
    `Halo ${name}, draft undangan "${title}" di IRVITE sudah lama belum dilanjutkan.`,
    '',
    'Apakah masih ingin dipakai? Kami siap membantu. Kalau tidak, boleh kami hapus?',
  ]);

export function buildPasswordResetWhatsApp(phone: string | null, name: string, url: string): string | null {
  return whatsAppTo(phone, [
    `Halo ${name}, ini link untuk membuat kata sandi baru akun IRVITE Anda:`,
    '',
    url,
    '',
    'Link berlaku 30 menit dan hanya bisa dipakai satu kali. Jangan bagikan ke siapa pun.',
  ]);
}

export type ClientAccountsAnswer<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

export async function requestClientAccounts<T>(
  path: string,
  change?: { method: 'PATCH' | 'POST' | 'PUT'; body?: unknown },
  request: typeof fetch = fetch,
): Promise<ClientAccountsAnswer<T>> {
  try {
    const res = await request(`/api/client-accounts${path}`, {
      method: change?.method ?? 'GET',
      cache: 'no-store',
      ...(change?.body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change.body) }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data };
    const message =
      res.status < 500 && typeof data?.message === 'string'
        ? data.message
        : 'Terjadi gangguan di server. Coba lagi.';
    return { ok: false, status: res.status, message };
  } catch {
    return { ok: false, status: 0, message: 'Koneksi terputus. Coba lagi.' };
  }
}
