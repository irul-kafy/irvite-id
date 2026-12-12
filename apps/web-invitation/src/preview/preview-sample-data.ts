/**
 * Preview-only sample data.
 *
 * These values are NEVER persisted to the database, never derived from real
 * Event/Guest/Invitation records, and must only be used by non-mutating
 * studio/catalog previews. They exist solely to give the GenericTheme renderer
 * believable content during Template Studio live preview.
 */

import type { PublicInvitationResponse } from '../types/public-invitation';

/** Stable preview unique code — clearly non-real */
export const PREVIEW_UNIQUE_CODE = '__PREVIEW__';

/**
 * Build deterministic sample invitation data for the preview renderer.
 * Returns a `PublicInvitationResponse`-shaped object with no real credentials.
 */
export function buildPreviewData(): PublicInvitationResponse {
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
      eventDate: '2026-10-18T08:00:00.000Z',
      locationDetails:
        'The Grand Ballroom\nHotel Mulia, Jakarta\nJl. Asia Afrika, Jakarta 10270',
    },
    template: null, // Config is injected via postMessage; template field unused in preview
    media: [],
    rsvp: {
      // Preview RSVP is always non-mutating — canRespond is false so no submission path is triggered
      response: 'PENDING',
      pax: null,
      canRespond: false,
    },
  };
}
