import type { PortalEvent } from './portal-api';

/** An invitation as the API answers it, for the tests of the portal pages. */
export const portalEvent = (over: Partial<PortalEvent> = {}): PortalEvent => ({
  id: 'ev-1',
  title: 'Pernikahan Rina & Budi',
  slug: 'rina-budi',
  status: 'DRAFT',
  isLive: false,
  isActivated: false,
  readOnly: false,
  eventDate: '2027-05-01T00:00:00.000Z',
  activeUntil: null,
  locationDetails: null,
  template: { name: 'Aetheria', themeCode: 'AETHERIA' },
  designLive: true,
  order: null,
  content: { partnerOneName: 'Rina', partnerTwoName: 'Budi' },
  groups: [],
  media: [],
  unusedMedia: [],
  stats: { guests: 0, yes: 0, no: 0, unanswered: 0, wishes: 0, attended: 0, giftNotes: 0 },
  checklist: { mempelai: false, acara: false, desain: true, tamu: false, aktivasi: false },
  activationNeeds: null,
  limits: { guests: 50, media: { PHOTO: 30, VIDEO: 1, AUDIO: 1 } },
  managePath: '/kelola/ev-1~kunci',
  client: { name: 'Rina', phone: '6281200000001' },
  ...over,
});

export const portalOrder = (over: Partial<NonNullable<PortalEvent['order']>> = {}) => ({
  referenceCode: 'IRV-AAAAAA',
  packageCode: 'SACRED',
  priceAmount: 149000,
  status: 'AWAITING_PAYMENT',
  createdAt: '2026-12-26T03:00:00.000Z',
  ...over,
});
