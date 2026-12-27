import { sendToPortal } from './portal-api';

export type InvitationStartMode = 'catalog' | 'blank';

export interface NewInvitation {
  startMode?: InvitationStartMode;
  themeCode: string;
  templateId?: string;
  partnerOneName: string;
  partnerTwoName: string;
  /** As a date field gives it: 2027-05-01. */
  eventDate: string;
}

export function invitationProblem({
  startMode = 'catalog',
  themeCode,
  templateId,
  partnerOneName,
  partnerTwoName,
  eventDate,
}: NewInvitation) {
  if (!partnerOneName.trim() || !partnerTwoName.trim()) return 'Isi nama kedua mempelai.';
  if (!eventDate) return 'Isi tanggal acara. Perkiraan juga boleh.';
  if (!/^20\d\d-\d\d-\d\d$/.test(eventDate)) return 'Tanggal acara belum benar.';
  if (startMode !== 'blank' && !themeCode && !templateId) return 'Pilih salah satu desain.';
  return null;
}

export const createInvitation = (invitation: NewInvitation, request: typeof fetch = fetch) => {
  const startMode = invitation.startMode ?? 'catalog';
  const selection =
    startMode === 'blank'
      ? { startMode: 'blank' as const }
      : invitation.templateId
        ? { templateId: invitation.templateId }
        : { themeCode: invitation.themeCode };
  return sendToPortal<{ id: string }>(
    '',
    {
      method: 'POST',
      body: {
        ...selection,
        partnerOneName: invitation.partnerOneName.trim(),
        partnerTwoName: invitation.partnerTwoName.trim(),
        eventDate: invitation.eventDate,
      },
    },
    request,
  );
};
