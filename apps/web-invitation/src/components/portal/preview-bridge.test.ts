import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PublicEventResponse } from '@/types/public-event';
import type { PortalGroup } from './portal-api';
import { portalEvent } from './portal-fixture';
import {
  applyPreviewPatch,
  buildPreviewPayload,
  clearSavedDraft,
  isTrustedPreviewMessage,
  normalizePreviewMedia,
} from './preview-bridge';

const basePublic: PublicEventResponse = {
  event: {
    title: 'Pernikahan Rina & Budi',
    description: null,
    eventDate: '2027-05-01T00:00:00.000Z',
    locationDetails: 'Jakarta',
    slug: 'rina-budi',
    content: {
      partnerOneName: 'Rina',
      partnerTwoName: 'Budi',
      greeting: 'Salam awal',
    },
  },
  template: {
    themeCode: 'AETHERIA',
    config: null,
  },
  media: [],
};

const groups: PortalGroup[] = [
  {
    key: 'mempelai',
    fields: [
      { key: 'partnerOneName', label: 'Nama panggilan wanita', type: 'text' },
      { key: 'partnerTwoName', label: 'Nama panggilan pria', type: 'text' },
    ],
    slots: [],
  },
  {
    key: 'acara',
    fields: [
      {
        key: 'ceremonies',
        label: 'Rangkaian acara',
        type: 'repeater',
        fields: [{ key: 'title', label: 'Nama acara', type: 'text' }],
      },
    ],
    slots: [],
  },
];

describe('isTrustedPreviewMessage (Koreksi #6)', () => {
  const parent = { id: 'parent' } as unknown as Window;
  const other = { id: 'other' } as unknown as Window;
  const validPayload = { type: 'IRVITE_PORTAL_PREVIEW', themeCode: 'SEKAR_KEDATON' };

  it('accepts only matching origin, event.source === window.parent, and valid message type', () => {
    assert.equal(
      isTrustedPreviewMessage(
        { origin: 'https://irvite.test', source: parent, data: validPayload },
        'https://irvite.test',
        parent,
      ),
      true,
    );
  });

  it('rejects mismatched origin', () => {
    assert.equal(
      isTrustedPreviewMessage(
        { origin: 'https://evil.test', source: parent, data: validPayload },
        'https://irvite.test',
        parent,
      ),
      false,
    );
  });

  it('rejects when event.source is not window.parent', () => {
    assert.equal(
      isTrustedPreviewMessage(
        { origin: 'https://irvite.test', source: other, data: validPayload },
        'https://irvite.test',
        parent,
      ),
      false,
    );
    assert.equal(
      isTrustedPreviewMessage(
        { origin: 'https://irvite.test', source: null, data: validPayload },
        'https://irvite.test',
        parent,
      ),
      false,
    );
  });

  it('rejects unknown payload shapes', () => {
    for (const data of [null, undefined, 'hello', { type: 'OTHER' }]) {
      assert.equal(
        isTrustedPreviewMessage(
          { origin: 'https://irvite.test', source: parent, data },
          'https://irvite.test',
          parent,
        ),
        false,
      );
    }
  });
});

describe('buildPreviewPayload & applyPreviewPatch', () => {
  it('uses the same trimming and repeater rules as saved content (Koreksi #6)', () => {
    const event = portalEvent({ groups });
    const msg = buildPreviewPayload(
      event,
      {
        mempelai: { partnerOneName: '  Nadia  ', partnerTwoName: '   ' },
        acara: { ceremonies: [{ title: '  Akad  ' }, { title: '   ' }] },
      },
      'SEKAR_KEDATON',
    );
    assert.equal(msg.type, 'IRVITE_PORTAL_PREVIEW');
    assert.equal(msg.themeCode, 'SEKAR_KEDATON');
    assert.deepEqual(msg.contentPatch, {
      partnerOneName: 'Nadia',
      ceremonies: [{ title: 'Akad' }],
    });
  });

  it('overrides themeCode and contentPatch without mutating initial data', () => {
    const snapshot = structuredClone(basePublic);
    const patched = applyPreviewPatch(basePublic, {
      type: 'IRVITE_PORTAL_PREVIEW',
      themeCode: 'SEKAR_KEDATON',
      contentPatch: { partnerOneName: 'Nadia' },
      locationDetails: 'Balai Kartini',
    });

    assert.equal(patched.template?.themeCode, 'SEKAR_KEDATON');
    assert.equal(patched.event.content?.partnerOneName, 'Nadia');
    assert.equal(patched.event.content?.partnerTwoName, 'Budi');
    assert.equal(patched.event.content?.greeting, 'Salam awal');
    assert.equal(patched.event.locationDetails, 'Balai Kartini');
    // Original object stays completely untouched.
    assert.deepEqual(basePublic, snapshot);
  });

  it('clears only the saved group draft so concurrent saves do not clobber other groups', () => {
    const drafts = {
      mempelai: { partnerOneName: 'Nadia' },
      acara: { locationDetails: 'Bandung' },
    };
    const afterMempelai = clearSavedDraft(drafts, 'mempelai');
    assert.deepEqual(afterMempelai, { acara: { locationDetails: 'Bandung' } });
    const afterBoth = clearSavedDraft(afterMempelai, 'acara');
    assert.deepEqual(afterBoth, {});
    // Original object not mutated.
    assert.ok(drafts.mempelai);
  });

  it('routes /client/ media URLs (including QRIS, bride, groom, gallery, and music) through /api-proxy/client in both media and mediaBySlot', () => {
    const qris = { id: 'm1', slot: 'qris', type: 'PHOTO' as const, order: 0, src: '/client/events/ev-1/media/m1/file' };
    const bride = { id: 'm2', slot: 'bride', type: 'PHOTO' as const, order: 0, src: '/client/events/ev-1/media/m2/file' };
    const groom = { id: 'm3', slot: 'groom', type: 'PHOTO' as const, order: 0, src: '/client/events/ev-1/media/m3/file' };
    const music = { id: 'm4', slot: 'bg-music', type: 'AUDIO' as const, order: 0, src: '/client/events/ev-1/media/m4/file' };
    const alreadyProxied = { id: 'm5', slot: 'hero', type: 'PHOTO' as const, order: 0, src: '/api-proxy/client/events/ev-1/media/m5/file' };
    const gallery = { id: 'm6', slot: 'gallery', type: 'PHOTO' as const, order: 0, src: '/templates/aetheria/thumbnail.webp' };
    const withMedia: PublicEventResponse = {
      ...basePublic,
      media: [qris, bride, groom, music, alreadyProxied, gallery],
      mediaBySlot: {
        qris: [qris],
        bride: [bride],
        groom: [groom],
        'bg-music': [music],
        hero: [alreadyProxied],
        gallery: [gallery],
      },
    };
    const snapshot = structuredClone(withMedia);
    const normalized = normalizePreviewMedia(withMedia);
    assert.equal(normalized.media[0].src, '/api-proxy/client/events/ev-1/media/m1/file');
    assert.equal(normalized.media[1].src, '/api-proxy/client/events/ev-1/media/m2/file');
    assert.equal(normalized.media[2].src, '/api-proxy/client/events/ev-1/media/m3/file');
    assert.equal(normalized.media[3].src, '/api-proxy/client/events/ev-1/media/m4/file');
    assert.equal(normalized.media[4].src, '/api-proxy/client/events/ev-1/media/m5/file');
    assert.equal(normalized.media[5].src, '/templates/aetheria/thumbnail.webp');
    assert.equal(normalized.mediaBySlot?.qris?.[0]?.src, '/api-proxy/client/events/ev-1/media/m1/file');
    assert.equal(normalized.mediaBySlot?.bride?.[0]?.src, '/api-proxy/client/events/ev-1/media/m2/file');
    assert.equal(normalized.mediaBySlot?.groom?.[0]?.src, '/api-proxy/client/events/ev-1/media/m3/file');
    assert.equal(normalized.mediaBySlot?.['bg-music']?.[0]?.src, '/api-proxy/client/events/ev-1/media/m4/file');
    assert.equal(normalized.mediaBySlot?.hero?.[0]?.src, '/api-proxy/client/events/ev-1/media/m5/file');
    assert.equal(normalized.mediaBySlot?.gallery?.[0]?.src, '/templates/aetheria/thumbnail.webp');
    // Original object stays untouched.
    assert.deepEqual(withMedia, snapshot);

    const patched = applyPreviewPatch(withMedia, {
      type: 'IRVITE_PORTAL_PREVIEW',
      contentPatch: { partnerOneName: 'Nadia' },
    });
    assert.equal(patched.mediaBySlot?.qris?.[0]?.src, '/api-proxy/client/events/ev-1/media/m1/file');
    assert.equal(patched.mediaBySlot?.['bg-music']?.[0]?.src, '/api-proxy/client/events/ev-1/media/m4/file');
  });
});
