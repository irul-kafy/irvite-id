import test from 'node:test';
import assert from 'node:assert/strict';
import type { RendererData } from './registry';
import { eventClock } from './event-facts';
import { adaptAetheriaData } from './aetheria/aetheria.adapter';
import { adaptOpalineNocturneData } from './opaline-nocturne/opaline-nocturne.adapter';
import { adaptRanahCintaData } from './ranah-cinta/ranah-cinta.adapter';
import { adaptRoyalVelvetContent, adaptRoyalVelvetMedia } from './royal-velvet/royal-velvet.adapter';
import { adaptSekarKedatonContent } from './sekar-kedaton/sekar-kedaton.adapter';
import { adaptSwargaDewataContent, adaptSwargaDewataMedia } from './swarga-dewata/swarga-dewata.adapter';

type Content = Record<string, unknown> | null;

/** What a client has right after "Buat undangan": names, a date without a time, and maybe a place. */
const payload = (content: Content, locationDetails: string | null, title = 'Pernikahan Rina & Bayu'): RendererData =>
  ({
    event: { title, description: null, eventDate: '2027-05-01T00:00:00.000Z', locationDetails, slug: 'rina-bayu', content },
    template: { themeCode: 'X', config: {} },
    media: [],
    mediaBySlot: {},
  }) as unknown as RendererData;

const flat = (adapt: typeof adaptRoyalVelvetContent | typeof adaptSwargaDewataContent) =>
  (data: RendererData, isPreview: boolean) =>
    adapt(data.event.content, data.event.title, data.event.eventDate, data.event.locationDetails, isPreview);

const themes: Record<string, (data: RendererData, isPreview: boolean) => unknown> = {
  AETHERIA: adaptAetheriaData,
  OPALINE_NOCTURNE: adaptOpalineNocturneData,
  RANAH_CINTA: adaptRanahCintaData,
  ROYAL_VELVET: flat(adaptRoyalVelvetContent),
  SWARGA_DEWATA: flat(adaptSwargaDewataContent),
  SEKAR_KEDATON: (data) => adaptSekarKedatonContent(data.event.content, data.event.title),
};
/** Sekar Kedaton never had sample values to fall back on. */
const withSamples = Object.entries(themes).filter(([theme]) => theme !== 'SEKAR_KEDATON');

/** People, places, accounts and links that belong to the demo couples. */
const INVENTED =
  /Bapak [A-Z]|Bpk|Ibu [A-Z]|Pasangan|Glasshouse|Conservatory|Ballroom|Bandung|Lembang|Padang|Senayan|Jakarta Selatan|Ubud|Balairung|maps\.google|google\.com\/maps|\b\d{10,}\b|"20(2[1-6])"|1[68][.:][03]0/;

for (const [theme, adapt] of Object.entries(themes)) {
  test(`${theme}: an invitation without details shows no invented people, places or accounts`, () => {
    for (const content of [null, { partnerOneName: 'Rina', partnerTwoName: 'Bayu' }]) {
      const text = JSON.stringify(adapt(payload(content, null), false));
      assert.doesNotMatch(text, INVENTED);
    }
  });

  test(`${theme}: a nickname that a demo couple also has stays that person`, () => {
    for (const [one, two] of [['Ayu', 'Bagus'], ['Citra', 'Galih'], ['Lyra', 'Elian'], ['Anindya', 'Rafi'], ['Salma', 'Fadli']]) {
      const text = JSON.stringify(adapt(payload({ partnerOneName: one, partnerTwoName: two }, null, `Pernikahan ${one} & ${two}`), false));
      assert.doesNotMatch(text, /Saraswati|Mahendra|Kirana|Prakoso|Adeline|Adhitama|Maharani|Pratama/);
    }
  });

  test(`${theme}: without any name the couple is called by role, not by a demo name`, () => {
    const text = JSON.stringify(adapt(payload(null, null, 'Acara keluarga'), false));
    assert.match(text, /Mempelai Wanita/);
    assert.match(text, /Mempelai Pria/);
  });

  test(`${theme}: a bank row without a number is left out`, () => {
    const text = JSON.stringify(
      adapt(payload({ giftAccounts: [{ bankName: 'BNI', accountNumber: '' }, { bankName: 'BRI', accountNumber: '0098', accountHolder: 'Rina' }] }, null), false),
    );
    assert.doesNotMatch(text, INVENTED);
    assert.doesNotMatch(text, /BNI/);
    assert.match(text, /"0098"/);
  });
}

for (const [theme, adapt] of withSamples) {
  test(`${theme}: the demo keeps its sample details`, () => {
    assert.match(JSON.stringify(adapt(payload(null, null), true)), INVENTED);
  });

  test(`${theme}: before the ceremonies are filled there is one card with the date and place, and no time`, () => {
    const data = adapt(payload(null, 'Balai Warga'), false) as {
      events?: { venue: string; startTime: string; address: string }[];
      ceremonies?: { venue: string; dateOnly?: boolean; address?: string; endDateTime?: string }[];
    };
    const cards = data.events ?? data.ceremonies ?? [];
    assert.equal(cards.length, 1);
    assert.equal(cards[0].venue, 'Balai Warga');
    assert.ok(!cards[0].address);
    if (data.events) assert.equal(data.events[0].startTime, '');
    else assert.equal(data.ceremonies?.[0].dateOnly, true);
  });

  test(`${theme}: a ceremony shows only what was filled in`, () => {
    const ceremonies = [
      { title: 'Akad', startDateTime: '2027-05-01T09:00', venue: 'Masjid Agung' },
      { title: 'Resepsi', startDateTime: '2027-05-01T11:00', venue: 'Rumah Rina' },
    ];
    const text = JSON.stringify(adapt(payload({ ceremonies }, 'Masjid Agung, Jl. Merdeka 1'), false));
    assert.doesNotMatch(text, INVENTED);
    // The place of the invitation belongs to the first ceremony only.
    assert.equal(text.split('Jl. Merdeka 1').length - 1, 1);
  });
}

test('a prayer of the couple is not credited to the source of the sample prayer', () => {
  for (const [theme, adapt] of withSamples) {
    const own = { prayer: 'Doa kami sendiri', quote: 'Kutipan kami sendiri' };
    const read = (content: Content) => {
      const data = adapt(payload(content, null), false) as { event?: { prayerSource: string }; prayerSource?: string };
      return data.event ? data.event.prayerSource : data.prayerSource;
    };
    assert.equal(read(own), '', theme);
    assert.equal(read({ ...own, prayerSource: 'Buku kami' }), 'Buku kami', theme);
    assert.ok(read(null), theme);
  }
});

/** The gallery photos a guest gets to see, per design. */
const galleries: Record<string, (data: RendererData, isPreview: boolean) => string[]> = {
  AETHERIA: (data, isPreview) => adaptAetheriaData(data, isPreview).gallery.map((photo) => photo.src),
  OPALINE_NOCTURNE: (data, isPreview) => adaptOpalineNocturneData(data, isPreview).gallery.map((photo) => photo.src),
  ROYAL_VELVET: (data, isPreview) => adaptRoyalVelvetMedia(data.mediaBySlot, data.media, isPreview).galleryPhotos,
  SWARGA_DEWATA: (data, isPreview) => adaptSwargaDewataMedia(data.mediaBySlot, data.media, isPreview).galleryPhotos,
};

for (const [theme, gallery] of Object.entries(galleries)) {
  test(`${theme}: a real invitation without gallery photos has an empty gallery, the demo keeps its samples`, () => {
    assert.deepEqual(gallery(payload(null, null), false), []);
    assert.ok(gallery(payload(null, null), true).length > 0);
  });

  test(`${theme}: a real gallery holds the uploaded photos and nothing else`, () => {
    const data = payload(null, null);
    const photos = [{ type: 'PHOTO', slot: 'gallery', order: 0, src: '/media/a.jpg' }, { type: 'PHOTO', slot: 'gallery', order: 1, src: '' }];
    data.mediaBySlot = { gallery: photos } as unknown as RendererData['mediaBySlot'];
    assert.deepEqual(gallery(data, false), ['/api-proxy/media/a.jpg']);
  });
}

test('eventClock reads the clock at the event, and nothing from a date without a time', () => {
  assert.equal(eventClock('2027-05-01T00:00:00.000Z', 'Asia/Jakarta'), '');
  assert.equal(eventClock('2027-05-01', 'Asia/Jakarta'), '');
  assert.equal(eventClock('2027-05-01T02:30:00.000Z', 'Asia/Makassar'), '10:30');
  assert.equal(eventClock(null, 'Asia/Jakarta'), '');
});
