import type { RendererData } from '../renderers/registry';
import { sampleEventDay } from '../utils/sample-event-day';
import { buildPreviewData } from './preview-sample-data';

/** The sample wedding on the public demo of a studio design (`/templates/custom/<id>`). */
export function buildPackageDemoFixture(
  template: RendererData['template'],
  day: string = sampleEventDay(),
): RendererData {
  const sample = buildPreviewData(day);
  return {
    event: {
      ...sample.event,
      content: {
        partnerOneName: 'Amira',
        partnerTwoName: 'Reza',
        partnerOneFullName: 'Amira Putri Maharani, S.Psi.',
        partnerTwoFullName: 'Reza Aditya Pratama, S.T.',
        partnerOneFamily: 'Putri dari Bapak Hendra Wijaya & Ibu Ratna Sari',
        partnerTwoFamily: 'Putra dari Bapak Surya Pratama & Ibu Dewi Kusuma',
        timeZone: 'Asia/Jakarta',
        openingText: sample.event.description,
        quote: 'Dua jiwa dengan satu pikiran, dua hati yang berdetak sebagai satu.',
        closingMessage:
          'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir dan memberikan doa restu.',
        ceremonies: [
          {
            title: 'Akad Nikah',
            startDateTime: `${day}T08:00`,
            endDateTime: `${day}T10:00`,
            venue: 'The Grand Ballroom, Hotel Mulia',
            address: 'Jl. Asia Afrika, Senayan, Jakarta Pusat',
          },
          {
            title: 'Resepsi Pernikahan',
            startDateTime: `${day}T11:00`,
            endDateTime: `${day}T14:00`,
            venue: 'The Grand Ballroom, Hotel Mulia',
            address: 'Jl. Asia Afrika, Senayan, Jakarta Pusat',
          },
        ],
        giftAccounts: [
          {
            bankName: 'BCA',
            accountNumber: '1234567890',
            accountHolder: 'Amira & Reza',
          },
        ],
      },
    },
    template,
    media: [],
    guest: sample.guest,
    invitation: sample.invitation,
    // Open, as a guest would see it. RsvpForm keeps the answer on the page in a demo.
    rsvp: { ...sample.rsvp, canRespond: true },
  };
}
