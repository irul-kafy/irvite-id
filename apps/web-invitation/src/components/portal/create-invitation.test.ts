import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInvitation, invitationProblem } from './create-invitation';
import { mergeAvailableDesigns, TemplatePicker } from './template-picker';

const input = { themeCode: 'AETHERIA', partnerOneName: ' Rina ', partnerTwoName: 'Budi', eventDate: '2027-05-01' };

describe('Buat undangan', () => {
  it('says what is missing before anything is sent', () => {
    assert.equal(invitationProblem(input), null);
    assert.equal(invitationProblem({ ...input, partnerTwoName: ' ' }), 'Isi nama kedua mempelai.');
    assert.equal(invitationProblem({ ...input, eventDate: '' }), 'Isi tanggal acara. Perkiraan juga boleh.');
    assert.equal(invitationProblem({ ...input, eventDate: '0202-05-01' }), 'Tanggal acara belum benar.');
    assert.equal(invitationProblem({ ...input, themeCode: '' }), 'Pilih salah satu desain.');
    assert.equal(invitationProblem({ ...input, themeCode: '', startMode: 'catalog' }), 'Pilih salah satu desain.');
    assert.equal(invitationProblem({ ...input, themeCode: '', startMode: 'blank' }), null);
  });

  it('sends trimmed names and returns the new invitation', async () => {
    const calls: RequestInit[] = [];
    const answer = await createInvitation(input, (async (_: string, init: RequestInit) => {
      calls.push(init);
      return new Response(JSON.stringify({ id: 'ev-9' }), { status: 201 });
    }) as typeof fetch);
    assert.equal(answer.ok && answer.data.id, 'ev-9');
    assert.deepEqual(JSON.parse(String(calls[0].body)), { ...input, partnerOneName: 'Rina' });
  });

  it('omits themeCode when starting blank in Studio', async () => {
    const calls: RequestInit[] = [];
    const answer = await createInvitation(
      { ...input, themeCode: '', startMode: 'blank' },
      (async (_: string, init: RequestInit) => {
        calls.push(init);
        return new Response(JSON.stringify({ id: 'ev-blank' }), { status: 201 });
      }) as typeof fetch,
    );
    assert.equal(answer.ok && answer.data.id, 'ev-blank');
    assert.deepEqual(JSON.parse(String(calls[0].body)), {
      startMode: 'blank',
      partnerOneName: 'Rina',
      partnerTwoName: 'Budi',
      eventDate: '2027-05-01',
    });
  });

  it('sends templateId (without themeCode) when picking an admin-created Studio template', async () => {
    const templateId = '33333333-3333-4333-8333-333333333333';
    assert.equal(
      invitationProblem({ ...input, themeCode: '', templateId }),
      null,
    );
    const calls: RequestInit[] = [];
    const answer = await createInvitation(
      { ...input, themeCode: '', templateId },
      (async (_: string, init: RequestInit) => {
        calls.push(init);
        return new Response(JSON.stringify({ id: 'ev-studio' }), { status: 201 });
      }) as typeof fetch,
    );
    assert.equal(answer.ok && answer.data.id, 'ev-studio');
    assert.deepEqual(JSON.parse(String(calls[0].body)), {
      templateId,
      partnerOneName: 'Rina',
      partnerTwoName: 'Budi',
      eventDate: '2027-05-01',
    });
  });
});

describe('mergeAvailableDesigns', () => {
  it('keeps available coded designs and appends published admin Studio templates', () => {
    const catalog = [
      {
        themeCode: 'AETHERIA',
        slug: 'aetheria',
        displayName: 'Aetheria',
        category: 'Fantasi',
        shortDescription: '',
        thumbnailPath: '/templates/aetheria/thumbnail.webp',
        demoPath: '/templates/aetheria/demo',
        sortOrder: 1,
        availability: 'AVAILABLE' as const,
      },
    ];
    const availability = [{ themeCode: 'AETHERIA', status: 'AVAILABLE' }];
    const packages = [
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: 'Karya Senja',
        themeCode: 'custom-senja',
        previewImageUrl: '/templates/assets/11111111-1111-4111-8111-111111111111/file',
      },
      {
        id: '44444444-4444-4444-8444-444444444444',
        name: 'Polosan',
        themeCode: 'custom-polos',
        previewImageUrl: null,
      },
    ];

    const merged = mergeAvailableDesigns(catalog, availability, packages);
    assert.equal(merged.length, 3);
    assert.equal(merged[0].themeCode, 'AETHERIA');
    assert.equal(merged[0].isStudio, undefined);
    assert.deepEqual(merged[1], {
      themeCode: 'custom-senja',
      displayName: 'Karya Senja',
      category: 'Template Studio',
      thumbnailPath: '/api-proxy/templates/assets/11111111-1111-4111-8111-111111111111/file',
      demoPath: '/templates/custom/33333333-3333-4333-8333-333333333333',
      templateId: '33333333-3333-4333-8333-333333333333',
      isStudio: true,
    });
    assert.equal(merged[2].thumbnailPath, '');
    assert.equal(merged[2].isStudio, true);
  });
});

describe('the design list', () => {
  const designs = [
    { themeCode: 'AETHERIA', displayName: 'Aetheria', category: 'Fantasi', thumbnailPath: '/a.webp', demoPath: '/templates/aetheria/demo' },
    { themeCode: 'ROYAL_VELVET', displayName: 'Royal Velvet', category: 'Klasik', thumbnailPath: '/r.webp', demoPath: '/templates/royal-velvet/demo' },
  ];
  const draw = (props: Partial<React.ComponentProps<typeof TemplatePicker>> = {}) =>
    renderToStaticMarkup(createElement(TemplatePicker, { designs, value: 'AETHERIA', onChange: () => {}, ...props }));

  it('offers every design with a way to see it first', () => {
    const html = draw();
    assert.equal(html.match(/type="radio"/g)?.length, 2);
    assert.match(html, /href="\/templates\/royal-velvet\/demo"/);
  });

  it('marks the design in use', () => {
    assert.match(draw({ current: 'ROYAL_VELVET' }), /Dipakai sekarang/);
  });

  it('says so when no design is available', () => {
    assert.match(draw({ designs: [] }), /Belum ada desain yang bisa dipilih/);
  });
});

it('keeps the sign-in window outside the form: a form inside a form reloads the page and loses the answers', () => {
  const source = readFileSync(new URL('./create-invitation-form.tsx', import.meta.url), 'utf8');
  const window = source.indexOf('<ClientAuthModal');
  assert.ok(window > source.indexOf('</form>'));
});
