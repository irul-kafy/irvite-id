/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, prefer-rest-params */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';

let currentToken: string | undefined = 'mock-superadmin-token';

const origRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function (id: string) {
  if (id === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) =>
          name === 'auth_token' && currentToken
            ? { value: currentToken }
            : undefined,
        delete: () => {},
      }),
    };
  }
  return origRequire.apply(this, arguments);
};

const { GET: SupervisorsGet } = require('../api/staff/supervisors/route');
const { PATCH: EventSupervisorPatch } = require('../api/events/[eventId]/supervisor/route');

test('Supervisor Assignment BFF & UI Contract', async (t) => {
  await t.test('1. GET /api/staff/supervisors rejects unauthenticated requests with 401', async () => {
    currentToken = undefined;
    const res = await SupervisorsGet();
    assert.equal(res.status, 401);
    currentToken = 'mock-superadmin-token';
  });

  await t.test('2. GET /api/staff/supervisors forwards Bearer token and returns supervisor list', async () => {
    mock.method(global, 'fetch', async (url: string | URL) => {
      assert.ok(String(url).endsWith('/staff/supervisors'));
      return new Response(
        JSON.stringify({
          data: [
            { id: 'sa-1', email: 'owner@irvite.id', role: 'SUPER_ADMIN' },
            { id: 'sup-1', email: 'pic@irvite.id', role: 'ADMIN' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const res = await SupervisorsGet();
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.data.length, 2);
    mock.restoreAll();
  });

  await t.test('3. PATCH /api/events/[eventId]/supervisor enforces CSRF origin and JSON content-type', async () => {
    const badOriginReq = new Request('http://localhost:3001/api/events/e1/supervisor', {
      method: 'PATCH',
      headers: {
        origin: 'https://evil.example.com',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ userId: 'sup-1' }),
    });
    const badOriginRes = await EventSupervisorPatch(badOriginReq, {
      params: Promise.resolve({ eventId: 'e1' }),
    });
    assert.equal(badOriginRes.status, 403);

    const badMediaReq = new Request('http://localhost:3001/api/events/e1/supervisor', {
      method: 'PATCH',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'text/plain',
      },
      body: 'userId=sup-1',
    });
    const badMediaRes = await EventSupervisorPatch(badMediaReq, {
      params: Promise.resolve({ eventId: 'e1' }),
    });
    assert.equal(badMediaRes.status, 415);
  });

  await t.test('4. PATCH /api/events/[eventId]/supervisor proxies valid assignment to API server', async () => {
    let forwardedBody: any = null;
    mock.method(global, 'fetch', async (url: string | URL, init?: RequestInit) => {
      assert.ok(String(url).endsWith('/events/e1/supervisor'));
      assert.equal(init?.method, 'PATCH');
      forwardedBody = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          id: 'e1',
          userId: 'sup-1',
          user: { id: 'sup-1', email: 'pic@irvite.id', role: 'ADMIN' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const req = new Request('http://localhost:3001/api/events/e1/supervisor', {
      method: 'PATCH',
      headers: {
        origin: 'http://localhost:3001',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ userId: 'sup-1' }),
    });
    const res = await EventSupervisorPatch(req, {
      params: Promise.resolve({ eventId: 'e1' }),
    });
    assert.equal(res.status, 200);
    assert.deepEqual(forwardedBody, { userId: 'sup-1' });
    const data = await res.json();
    assert.equal(data.user.email, 'pic@irvite.id');
    mock.restoreAll();
  });

  await t.test('5. Events pages wire supervisor badge, assignment panel, and create dropdown', () => {
    const eventsListSrc = fs.readFileSync(path.resolve(__dirname, 'page.tsx'), 'utf8');
    const eventDetailSrc = fs.readFileSync(path.resolve(__dirname, '[eventId]/page.tsx'), 'utf8');
    const createEventSrc = fs.readFileSync(path.resolve(__dirname, 'create/page.tsx'), 'utf8');

    assert.ok(eventsListSrc.includes('Supervisor:'), 'Events list must display Supervisor badge for SUPER_ADMIN');
    assert.ok(eventDetailSrc.includes('card-supervisor-assignment'), 'Event detail must render supervisor assignment card');
    assert.ok(eventDetailSrc.includes('/api/events/${eventId}/supervisor'), 'Event detail must PATCH supervisor assignment endpoint');
    assert.ok(createEventSrc.includes('assignedUserId'), 'Create event page must support optional assignedUserId');
  });
});
