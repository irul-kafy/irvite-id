import { createContext, useContext } from 'react';
import type { FormValues } from './content-form';
import type { PortalEvent } from './portal-api';

export interface Portal {
  event: PortalEvent;
  /** Loads the invitation again; the page keeps what is typed meanwhile. False when that failed. */
  reload: () => Promise<boolean>;
  /** The session ended while working: sign in over the page, nothing on it is lost. */
  askToSignIn: () => void;
  /** Goes up with every reload, so the preview follows. */
  previewVersion: number;
  /** What is typed in Isi data but not saved yet, by part. */
  drafts: Record<string, FormValues>;
  setDraft: (group: string, values: FormValues | null) => void;
  /** Design currently being tried in Tampilan (never saved until Simpan is clicked). */
  tryThemeCode: string | null;
  setTryThemeCode: (code: string | null) => void;
  /** Admin-created Studio template currently being tried in Tampilan. */
  tryTemplateId: string | null;
  setTryTemplateId: (id: string | null) => void;
  /** Fullscreen preview overlay (used on mobile and by Lihat penuh). */
  previewOpen: boolean;
  setPreviewOpen: (open: boolean) => void;
  /** Preview frame mode shared between the topbar controls and the preview pane. */
  previewMode: 'hp' | 'laptop';
  setPreviewMode: (mode: 'hp' | 'laptop') => void;
  /** Optional caption shown above the preview frame. */
  previewNote: string | null;
  setPreviewNote: (note: string | null) => void;
  /** Highlights the preview caption in warning cream when sections don't carry over. */
  previewWarn: boolean;
  setPreviewWarn: (warn: boolean) => void;
}

export const PortalContext = createContext<Portal | null>(null);

export function usePortal(): Portal {
  const portal = useContext(PortalContext);
  if (!portal) throw new Error('usePortal needs a PortalProvider');
  return portal;
}
