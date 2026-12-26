export interface CreateInvitationDraft {
  partnerOneName: string;
  partnerTwoName: string;
  eventDate: string;
  themeCode: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const CREATE_DRAFT_KEY = 'irvite_create_invitation_draft_v1';

/**
 * Allows only safe single-slash internal relative paths so `?kembali=` can never
 * redirect to an external origin, protocol-relative URL, or back into `/masuk`.
 */
export function resolveSafeReturnPath(
  raw: string | null | undefined,
  fallback = '/undangan-saya',
): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return fallback;
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (trimmed.includes('\\')) return fallback;

  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) return fallback;
  }

  const pathname = trimmed.split('?')[0].split('#')[0];
  if (pathname === '/masuk' || pathname.startsWith('/masuk/')) {
    return fallback;
  }

  return trimmed;
}

export function saveCreateDraft(
  storage: StorageLike | null | undefined,
  draft: CreateInvitationDraft,
): void {
  if (!storage) return;
  try {
    storage.setItem(CREATE_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore quota/privacy errors
  }
}

export function loadCreateDraft(
  storage: StorageLike | null | undefined,
): CreateInvitationDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CREATE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CreateInvitationDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      partnerOneName: typeof parsed.partnerOneName === 'string' ? parsed.partnerOneName : '',
      partnerTwoName: typeof parsed.partnerTwoName === 'string' ? parsed.partnerTwoName : '',
      eventDate: typeof parsed.eventDate === 'string' ? parsed.eventDate : '',
      themeCode: typeof parsed.themeCode === 'string' ? parsed.themeCode : '',
    };
  } catch {
    return null;
  }
}

export function clearCreateDraft(storage: StorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(CREATE_DRAFT_KEY);
  } catch {
    // Ignore
  }
}
