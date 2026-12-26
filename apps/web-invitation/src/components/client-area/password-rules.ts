export const MIN_PASSWORD_LENGTH = 6;

export function passwordProblem(next: string, repeated: string): string | null {
  if (next.length < MIN_PASSWORD_LENGTH) return `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  if (next !== repeated) return 'Ulangi kata sandi belum sama.';
  return null;
}

/** The token travels after the #, which browsers never send to a server. */
export function readResetToken(hash: string): string | null {
  return /^#token=([\w-]{20,100})$/.exec(hash)?.[1] ?? null;
}

export type PasswordResult = { ok: true } | { ok: false; signedOut: boolean; message: string };

const UNREACHABLE = 'Gagal menghubungi server. Coba lagi.';

export async function sendPassword(
  url: string,
  body: Record<string, string>,
  request: typeof fetch = fetch,
): Promise<PasswordResult> {
  try {
    const res = await request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true };
    const data = await res.json().catch(() => null);
    const message = res.status < 500 && typeof data?.message === 'string' ? data.message : UNREACHABLE;
    return { ok: false, signedOut: res.status === 401, message };
  } catch {
    return { ok: false, signedOut: false, message: UNREACHABLE };
  }
}
