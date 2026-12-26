import { Role } from 'database';
import {
  CLIENT_ACTOR,
  eventScope,
  isActivated,
  isClientMade,
  isReadOnly,
  resolveEventGuestLimit,
  type ActorRole,
} from './event-access';

describe('who may open an event', () => {
  it.each<[ActorRole, object]>([
    [Role.SUPER_ADMIN, { id: 'ev' }],
    [Role.ADMIN, { id: 'ev', userId: 'me' }],
    [Role.STAFF, { id: 'ev', userId: 'me' }],
    [CLIENT_ACTOR, { id: 'ev', clientAccountId: 'me' }],
  ])('%s', (role, scope) => {
    expect(eventScope('ev', 'me', role)).toEqual(scope);
  });
});

describe('the state of an invitation', () => {
  it('knows an invitation the client made by its note', () => {
    expect(isClientMade('[PENGAJUAN KLIEN #IRV-1A2B3C]\nPemesan: Rina')).toBe(
      true,
    );
    expect(isClientMade('[PENGAJUAN KLIEN]')).toBe(true);
    expect(isClientMade('Akad dan resepsi')).toBe(false);
    expect(isClientMade(null)).toBe(false);
  });

  it.each([
    ['PUBLISHED', null, true],
    ['DRAFT', null, false],
    ['DRAFT', 'DRAFT', false],
    ['DRAFT', 'AWAITING_PAYMENT', false],
    ['DRAFT', 'CANCELLED', false],
    ['DRAFT', 'PAID', true],
    ['DRAFT', 'IN_PROGRESS', true],
    ['DRAFT', 'LIVE', true],
    ['DRAFT', 'COMPLETED', true],
  ])('%s with order %s: activated %s', (status, order, expected) => {
    expect(
      isActivated({ status, order: order ? { status: order } : null }),
    ).toBe(expected);
  });

  it('is read only when archived or past its active period, never as a draft', () => {
    const now = new Date('2027-06-01T00:00:00Z');
    const longAgo = new Date('2026-01-01T00:00:00Z');
    const later = new Date('2027-12-01T00:00:00Z');
    const base = { eventDate: longAgo, activeUntil: null };
    expect(isReadOnly({ ...base, status: 'DRAFT' }, now)).toBe(false);
    expect(isReadOnly({ ...base, status: 'ARCHIVED' }, now)).toBe(true);
    expect(isReadOnly({ ...base, status: 'PUBLISHED' }, now)).toBe(true);
    expect(
      isReadOnly({ ...base, status: 'PUBLISHED', activeUntil: later }, now),
    ).toBe(false);
  });
});

describe('the guest limit', () => {
  const order = (status: string) => ({
    status,
    packageCode: 'SIGNATURE',
    options: { entitlements: { maxGuests: 300 } },
  });
  const trial = {
    status: 'DRAFT',
    description: '[PENGAJUAN KLIEN]',
    clientAccountId: 'c1',
  };

  it('is 50 until the package of the client is paid', () => {
    expect(resolveEventGuestLimit(trial, null)).toBe(50);
    expect(resolveEventGuestLimit(trial, order('AWAITING_PAYMENT'))).toBe(50);
    expect(resolveEventGuestLimit(trial, order('PAID'))).toBe(300);
    expect(
      resolveEventGuestLimit({ ...trial, status: 'PUBLISHED' }, order('LIVE')),
    ).toBe(300);
  });

  it('leaves invitations made by the team as they were', () => {
    const own = { ...trial, description: null };
    expect(resolveEventGuestLimit(own, null)).toBeNull();
    expect(resolveEventGuestLimit(own, order('DRAFT'))).toBe(300);
  });

  it('leaves orders from before client accounts as they were', () => {
    expect(
      resolveEventGuestLimit(
        { ...trial, clientAccountId: null },
        order('DRAFT'),
      ),
    ).toBe(300);
  });
});
