/**
 * Preview-only sample data.
 *
 * These values are NEVER persisted to the database, never derived from real
 * Event/Guest/Invitation records, and must only be used by non-mutating
 * studio/catalog previews. They exist solely to give the GenericTheme renderer
 * believable content during Template Studio live preview.
 */

import type { PublicInvitationResponse } from '../types/public-invitation';
import { sampleEventDay } from '../utils/sample-event-day';

/** Stable preview unique code — clearly non-real */
export const PREVIEW_UNIQUE_CODE = '__PREVIEW__';

/**
 * Build sample invitation data for the preview renderer, with the wedding on `day`.
 * Returns a `PublicInvitationResponse`-shaped object with no real credentials.
 */
export function buildPreviewData(day: string = sampleEventDay()): PublicInvitationResponse {
  return {
    invitation: {
      customMessage:
        'Dengan penuh rasa syukur, kami mengundang Bapak/Ibu/Saudara/i untuk hadir di hari bahagia kami.',
    },
    guest: {
      name: 'Bapak/Ibu Tamu Undangan',
      customGreeting: 'Kehadiran Anda adalah kebahagiaan bagi kami.',
      maxPax: 2,
    },
    event: {
      title: 'Reza & Amira',
      description:
        'Merayakan cinta dan awal yang baru, bersama orang-orang tersayang.',
      eventDate: `${day}T08:00:00+07:00`,
      locationDetails:
        'The Grand Ballroom\nHotel Mulia, Jakarta\nJl. Asia Afrika, Jakarta 10270',
    },
    template: null, // Config is injected via postMessage; template field unused in preview
    media: [],
    rsvp: {
      // Open, as a guest would see it. RsvpForm keeps the answer on the page for PREVIEW_UNIQUE_CODE.
      response: 'PENDING',
      pax: null,
      canRespond: true,
    },
  };
}

/**
 * Couple content for the template studio only, so every text and widget bound to it shows an example.
 * Follows the names and place typed under "Data contoh"; the nicknames themselves stay with
 * `config.sampleData`. Never used when a real event is open.
 */
export function sampleContent(
  sample: { partnerOneName?: string; partnerTwoName?: string; locationLabel?: string } = {},
  day: string = sampleEventDay(),
): Record<string, unknown> {
  const one = sample.partnerOneName?.trim();
  const two = sample.partnerTwoName?.trim();
  const venue = 'The Grand Ballroom, Hotel Mulia';
  const address = 'Jl. Asia Afrika, Senayan, Jakarta Pusat';
  return {
    partnerOneFullName: one ? `${one} (nama lengkap)` : 'Amira Putri Maharani, S.Psi.',
    partnerTwoFullName: two ? `${two} (nama lengkap)` : 'Reza Aditya Pratama, S.T.',
    partnerOneFamily: 'Putri dari Bapak Hendra Wijaya\n& Ibu Ratna Sari',
    partnerTwoFamily: 'Putra dari Bapak Surya Pratama\n& Ibu Dewi Kusuma',
    statement: 'Dua jiwa dengan satu pikiran, dua hati yang berdetak sebagai satu.',
    prayer: 'Semoga Allah menghimpun yang terserak dari keduanya dan memberkahi mereka berdua.',
    prayerSource: 'Doa untuk kedua mempelai',
    timeZone: 'Asia/Jakarta',
    ceremonies: [
      {
        title: 'Akad Nikah',
        startDateTime: `${day}T08:00`,
        endDateTime: `${day}T10:00`,
        venue: sample.locationLabel?.trim() || venue,
        address,
        mapsUrl: 'https://maps.google.com/?q=Hotel+Mulia+Senayan',
      },
      {
        title: 'Resepsi Pernikahan',
        startDateTime: `${day}T11:00`,
        endDateTime: `${day}T14:00`,
        venue,
        address,
      },
    ],
    story: [
      { year: '2021', title: 'Pertemuan Pertama', description: 'Kami berkenalan di sebuah acara kampus.' },
      { year: '2026', title: 'Lamaran', description: 'Kedua keluarga bertemu dan memberi restu.' },
    ],
    giftAccounts: [{ bankName: 'Bank Contoh', accountNumber: '1234567890', accountHolder: 'Nama Pemilik Rekening' }],
  };
}
