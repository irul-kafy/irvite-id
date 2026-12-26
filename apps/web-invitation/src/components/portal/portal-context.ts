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
}

export const PortalContext = createContext<Portal | null>(null);

export function usePortal(): Portal {
  const portal = useContext(PortalContext);
  if (!portal) throw new Error('usePortal needs a PortalProvider');
  return portal;
}
