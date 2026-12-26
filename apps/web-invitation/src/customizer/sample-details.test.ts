import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDemoFixture } from '../demo';
import {
  buildDraftSubmissionPayload,
  buildWhatsappOrderUrl,
  extractInitialCustomizationState,
} from './template-customizer';
import type { ClientCustomizationState } from './template-customizer';

const THEMES = ['SEKAR_KEDATON', 'OPALINE_NOCTURNE', 'AETHERIA', 'RANAH_CINTA', 'SWARGA_DEWATA', 'ROYAL_VELVET'];

const saved = (themeCode: string, change: (sample: ClientCustomizationState) => Partial<ClientCustomizationState> = () => ({})) => {
  const sample = extractInitialCustomizationState(getDemoFixture(themeCode)!);
  return buildDraftSubmissionPayload({
    themeCode,
    clientName: '',
    clientWhatsapp: '',
    state: { ...sample, ...change(sample) },
    sample,
  });
};

describe('sample details of a demo do not become details of an invitation', () => {
  for (const theme of THEMES) {
    it(`${theme}: an untouched demo leaves its people, places, accounts and story behind`, () => {
      const { content, eventDate, locationDetails } = saved(theme);
      for (const key of ['partnerOneFullName', 'partnerTwoFullName', 'giftAccounts', 'story', 'stories']) {
        assert.equal(content[key], undefined, key);
      }
      assert.deepEqual([content.partnerOneFamily, content.partnerTwoFamily, content.ceremonies], ['', '', []]);
      assert.equal(locationDetails, '');
      // The chosen names and the day make the invitation; a day alone has no time to announce.
      assert.ok(content.partnerOneName && content.partnerTwoName);
      assert.match(eventDate, /^\d{4}-\d{2}-\d{2}$/);
    });
  }

  it('does not tell the admin a sample place as the place of the wedding', () => {
    const sample = extractInitialCustomizationState(getDemoFixture('AETHERIA')!);
    const url = buildWhatsappOrderUrl({
      adminPhone: '6280000000000',
      referenceCode: 'IRV-AAAAAA',
      templateDisplayName: 'Aetheria',
      themeCode: 'AETHERIA',
      clientName: 'Rina',
      clientWhatsapp: '081200000000',
      state: { ...sample, ceremonies: [{ ...sample.ceremonies[0], startDateTime: '2027-05-01T09:00' }] },
      sample,
    });
    assert.match(decodeURIComponent(url), /\*Lokasi:\* -/);
    assert.match(decodeURIComponent(url), /\*Jadwal Utama:\* 2027-05-01 Pukul 09:00/);
  });

  it('keeps the texts of the design', () => {
    const { content } = saved('SEKAR_KEDATON');
    assert.ok(content.intro && content.prayer && content.closing);
  });

  it('keeps everything the client filled in', () => {
    const { content, eventDate, locationDetails } = saved('AETHERIA', (sample) => ({
      partnerOneFullName: 'Rina Kartika',
      partnerTwoFamily: 'Putra dari Bapak Hadi',
      ceremonies: [{ ...sample.ceremonies[0], title: 'Akad', venue: 'Masjid Agung', startDateTime: '2027-05-01T09:00', endDateTime: '' }, sample.ceremonies[1]],
      giftAccounts: [{ ...sample.giftAccounts[0], accountNumber: '111222333', accountHolder: 'Rina' }, sample.giftAccounts[1]],
      stories: [{ ...sample.stories[0], title: 'Bertemu di kampus' }, ...sample.stories.slice(1)],
    }));
    assert.equal(content.partnerOneFullName, 'Rina Kartika');
    assert.equal(content.partnerTwoFamily, 'Putra dari Bapak Hadi');
    // The sample address and map would send guests somewhere else; two designs need an address.
    assert.deepEqual(content.ceremonies, [{ title: 'Akad', startDateTime: '2027-05-01T09:00', venue: 'Masjid Agung', address: 'Masjid Agung' }]);
    assert.deepEqual(content.giftAccounts, [
      { bankName: 'Bank Central Asia (BCA)', accountNumber: '111222333', accountHolder: 'Rina' },
    ]);
    assert.deepEqual((content.story as { title: string }[]).map(({ title }) => title), ['Bertemu di kampus']);
    assert.equal(eventDate, '2027-05-01T09:00:00+07:00');
    assert.equal(locationDetails, 'Masjid Agung');
  });

  it('keeps only the day when a ceremony got another time but still has the sample place', () => {
    const { content, eventDate, locationDetails } = saved('AETHERIA', (sample) => ({
      ceremonies: sample.ceremonies.map((row) => ({ ...row, title: 'Akad', startDateTime: '2027-05-01T09:00' })),
    }));
    assert.deepEqual(content.ceremonies, []);
    assert.equal(eventDate, '2027-05-01');
    assert.equal(locationDetails, '');
  });

  it('keeps a place whose address the client filled in, without the sample map', () => {
    const { content } = saved('AETHERIA', (sample) => ({
      ceremonies: [{ ...sample.ceremonies[0], address: 'Jl. Melati 5, Bandung' }],
    }));
    const [row] = content.ceremonies as { address: string; mapsUrl?: string }[];
    assert.equal(row.address, 'Jl. Melati 5, Bandung');
    assert.equal(row.mapsUrl, undefined);
  });

  it('drops a sample account number even when the name next to it was changed', () => {
    const { content } = saved('AETHERIA', (sample) => ({
      giftAccounts: sample.giftAccounts.map((account) => ({ ...account, accountHolder: 'Rina' })),
    }));
    assert.equal(content.giftAccounts, undefined);
  });
});
