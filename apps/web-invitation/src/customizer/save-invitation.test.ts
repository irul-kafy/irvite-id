import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { saveInvitation, savesAsInvitation } from './save-invitation';

const payload = {
  themeCode: 'AETHERIA',
  clientName: '',
  clientWhatsapp: '',
  packageCode: 'UNSELECTED' as const,
  options: undefined,
  clientNotes: undefined,
  eventDate: '2027-05-01T08:00:00+07:00',
  locationDetails: 'Bandung',
  content: { partnerOneName: 'Rina', partnerTwoName: 'Budi' },
  photos: [{ slot: 'hero', dataUrl: 'data:image/jpeg;base64,AAAA', order: 0 }],
};

const server = (...answers: [number, unknown][]) => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const [status, body] = answers[calls.length - 1];
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { calls, request };
};

describe('Simpan on a demo page', () => {
  it('makes an invitation of the account, without anything about an order', async () => {
    const { calls, request } = server([201, { id: 'ev-1' }]);
    assert.deepEqual(await saveInvitation(payload, request), { kind: 'saved', id: 'ev-1', withPhotos: true });
    assert.equal(calls[0].url, '/api/client/events');
    assert.deepEqual(Object.keys(calls[0].body).sort(), ['content', 'eventDate', 'photos', 'themeCode']);
  });

  it('asks to sign in and passes the reason of a refusal on', async () => {
    assert.deepEqual(await saveInvitation(payload, server([401, {}]).request), { kind: 'signed-out' });
    assert.deepEqual(await saveInvitation(payload, server([409, { message: 'Maksimal 5 undangan.' }]).request), {
      kind: 'refused',
      message: 'Maksimal 5 undangan.',
    });
  });

  // One request may carry only so much: the text matters more than the photos.
  it('saves without photos when they are too big for one request', async () => {
    const { calls, request } = server([413, {}], [201, { id: 'ev-1' }]);
    assert.deepEqual(await saveInvitation(payload, request), { kind: 'saved', id: 'ev-1', withPhotos: false });
    assert.deepEqual(calls[1].body.photos, []);
  });

  it('keeps the old draft for designs without a portal, and for a draft that is open', () => {
    assert.equal(savesAsInvitation('aetheria', null), true);
    assert.equal(savesAsInvitation('custom-9', null), false);
    assert.equal(savesAsInvitation('aetheria', 'd-1'), false);
  });
});
