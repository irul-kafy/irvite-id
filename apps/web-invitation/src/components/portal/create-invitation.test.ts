import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInvitation, invitationProblem } from './create-invitation';
import { TemplatePicker } from './template-picker';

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
