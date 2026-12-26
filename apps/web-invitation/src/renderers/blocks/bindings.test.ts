import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MULTILINE_BINDINGS, contentBindings, resolveBindingText, type BindingContext } from './bindings';
import { normalizeConfig } from '../../utils/config-normalizer';

const NEW_KEYS = [
  'partnerOneFullName',
  'partnerTwoFullName',
  'partnerOneFamily',
  'partnerTwoFamily',
  'statement',
  'prayer',
  'prayerSource',
  'secondEventName',
  'secondEventTime',
  'secondEventVenue',
  'secondEventAddress',
] as const;

const content = {
  partnerOneFullName: ' Raka Pratama, S.T. ',
  partnerTwoFullName: 'Sinta Dewi',
  partnerOneFamily: 'Putra dari Bapak A\n& Ibu B',
  partnerTwoFamily: 'Putri dari Bapak C & Ibu D',
  statement: 'Dan di antara tanda-tanda-Nya',
  prayer: 'Semoga berkah',
  prayerSource: 'QS. Ar-Rum: 21',
  ceremonies: [
    { title: 'Akad', startDateTime: '2026-10-18T08:30', venue: 'Masjid', address: 'Jl. 1' },
    { title: 'Resepsi', startDateTime: '2026-10-18T11:00', venue: 'Gedung', address: 'Jl. 2' },
  ],
};
const EVENT_DATE = '2026-10-18T00:30:00Z';

const base = {
  coupleTitle: 'Raka & Sinta',
  partnerOneName: 'Raka',
  partnerTwoName: 'Sinta',
  eventDate: '',
  eventTime: '',
  locationName: '',
  locationAddress: '',
  introText: '',
};
const ctx = (raw: Record<string, unknown>): BindingContext => ({ ...base, ...contentBindings(raw, 'Asia/Makassar', EVENT_DATE) });

describe('couple data bindings (Fase F4)', () => {
  it('reads every new field', () => {
    assert.deepEqual(contentBindings(content, 'Asia/Makassar', EVENT_DATE), {
      partnerOneFullName: 'Raka Pratama, S.T.',
      partnerTwoFullName: 'Sinta Dewi',
      partnerOneFamily: 'Putra dari Bapak A\n& Ibu B',
      partnerTwoFamily: 'Putri dari Bapak C & Ibu D',
      statement: 'Dan di antara tanda-tanda-Nya',
      prayer: 'Semoga berkah',
      prayerSource: 'QS. Ar-Rum: 21',
      secondEventName: 'Resepsi',
      secondEventTime: '11:00 WITA',
      secondEventVenue: 'Gedung',
      secondEventAddress: 'Jl. 2',
    });
  });

  it('adds the date when the second event is on another day', () => {
    const later = { ceremonies: [content.ceremonies[0], { title: 'Ngunduh Mantu', startDateTime: '2026-10-25T10:00' }] };
    assert.equal(contentBindings(later, 'Asia/Makassar', EVENT_DATE).secondEventTime, 'Minggu, 25 Oktober 2026, 10:00 WITA');
  });

  it('is empty, never undefined, for missing or malformed data', () => {
    for (const raw of [{}, { ceremonies: 'x', prayer: 5 }, { ceremonies: [null, null] }, { ceremonies: [{ title: 'Akad' }], statement: '  ' }]) {
      const values = contentBindings(raw as Record<string, unknown>, null, 'bukan tanggal');
      assert.deepEqual(Object.keys(values).sort(), [...NEW_KEYS].sort());
      assert.ok(Object.values(values).every((v) => v === ''));
    }
  });

  it('resolves each key, else the fallback text, else nothing', () => {
    const full = ctx(content);
    for (const bindingKey of NEW_KEYS) {
      assert.equal(resolveBindingText({ bindingKey, text: 'teks lama' }, full), contentBindings(content, 'Asia/Makassar', EVENT_DATE)[bindingKey]);
      assert.equal(resolveBindingText({ bindingKey, fallbackText: 'cadangan' }, ctx({})), 'cadangan');
      assert.equal(resolveBindingText({ bindingKey }, ctx({})), '');
    }
  });

  it('keeps the line breaks of the long fields', () => {
    for (const key of ['partnerOneFamily', 'partnerTwoFamily', 'statement', 'prayer', 'secondEventAddress'] as const) {
      assert.ok(MULTILINE_BINDINGS.has(key));
    }
    assert.ok(!MULTILINE_BINDINGS.has('introText'));
  });

  it('the normalizer keeps the new keys and styles the new widgets', () => {
    const el = { label: 'x', x: 0, y: 0, width: 200, zIndex: 1, opacity: 1 };
    const config = normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      renderRevision: 2,
      blocks: [
        { id: 'c', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: [] },
        {
          id: 'b',
          kind: 'custom',
          label: 'B',
          height: { mode: 'auto' },
          elements: [
            ...NEW_KEYS.map((bindingKey) => ({ ...el, id: bindingKey, kind: 'text', bindingKey })),
            ...['story', 'schedule'].map((widgetKey) => ({
              ...el,
              id: widgetKey,
              kind: 'widget',
              widgetKey,
              widgetStyle: { accentColor: '#C9A84C' },
            })),
            { ...el, id: 'story2', kind: 'widget', widgetKey: 'story' },
          ],
        },
      ],
    });
    const elements = config.blocks![1].elements;
    assert.deepEqual(elements.slice(0, 11).map((e) => e.bindingKey), [...NEW_KEYS]);
    assert.deepEqual(elements.slice(11).map((e) => [e.widgetKey, e.widgetStyle]), [
      ['story', { accentColor: '#C9A84C' }],
      ['schedule', { accentColor: '#C9A84C' }],
    ]);
  });
});
