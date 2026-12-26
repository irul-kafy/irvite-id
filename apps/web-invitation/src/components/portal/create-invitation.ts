import { sendToPortal } from './portal-api';

export interface NewInvitation {
  themeCode: string;
  partnerOneName: string;
  partnerTwoName: string;
  /** As a date field gives it: 2027-05-01. */
  eventDate: string;
}

export function invitationProblem({ themeCode, partnerOneName, partnerTwoName, eventDate }: NewInvitation) {
  if (!partnerOneName.trim() || !partnerTwoName.trim()) return 'Isi nama kedua mempelai.';
  if (!eventDate) return 'Isi tanggal acara. Perkiraan juga boleh.';
  if (!/^20\d\d-\d\d-\d\d$/.test(eventDate)) return 'Tanggal acara belum benar.';
  if (!themeCode) return 'Pilih salah satu desain.';
  return null;
}

export const createInvitation = (invitation: NewInvitation, request: typeof fetch = fetch) =>
  sendToPortal<{ id: string }>(
    '',
    {
      method: 'POST',
      body: {
        ...invitation,
        partnerOneName: invitation.partnerOneName.trim(),
        partnerTwoName: invitation.partnerTwoName.trim(),
      },
    },
    request,
  );
