import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { ClientPasswordsService } from './client-passwords.service';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

type Data = Record<string, unknown>;
const lastCall = (mock: jest.Mock) =>
  (mock.mock.calls.at(-1) as [{ where: Data; data: Data }])[0];

describe('client passwords', () => {
  let oldHash: string;
  const account = {
    findUnique: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
  };
  const resets = {
    findUnique: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
  };
  const prisma = {
    clientAccount: account,
    clientPasswordReset: resets,
    $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
  };
  const auth = { signToken: jest.fn().mockReturnValue('new-token') };
  const logs = { record: jest.fn() };
  const service = new ClientPasswordsService(
    prisma as never,
    auth as never,
    logs as never,
  );

  beforeAll(async () => {
    oldHash = await argon2.hash('rahasia-lama', { type: argon2.argon2id });
  });

  const row = (over: Data = {}) => ({
    id: 'client-1',
    name: 'Ratna',
    phone: '6281200000000',
    email: null,
    isActive: true,
    sessionVersion: 3,
    passwordHash: oldHash,
    ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    account.findUnique.mockResolvedValue(row());
    account.updateMany.mockResolvedValue({ count: 1 });
    resets.updateMany.mockResolvedValue({ count: 1 });
    resets.create.mockResolvedValue({});
  });

  describe('change', () => {
    it('stores the new password, ends every other session and keeps this one', async () => {
      await expect(
        service.change('client-1', 'rahasia-lama', 'rahasia-baru'),
      ).resolves.toEqual({ accessToken: 'new-token' });

      const { where, data } = lastCall(account.updateMany);
      expect(where).toEqual({ id: 'client-1', sessionVersion: 3 });
      expect(data.sessionVersion).toEqual({ increment: 1 });
      await expect(
        argon2.verify(data.passwordHash as string, 'rahasia-baru'),
      ).resolves.toBe(true);
      expect(auth.signToken).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'client-1', sessionVersion: 4 }),
      );
    });

    it('makes unused reset links useless', async () => {
      await service.change('client-1', 'rahasia-lama', 'rahasia-baru');
      expect(lastCall(resets.updateMany).where).toEqual({
        clientAccountId: 'client-1',
        usedAt: null,
      });
    });

    // 401 means "signed out" to the website, so a wrong password must not be one.
    it.each([
      ['a wrong old password', 'salah-semua', 'rahasia-baru'],
      ['the same password again', 'rahasia-lama', 'rahasia-lama'],
    ])('refuses %s', async (_, current, next) => {
      await expect(service.change('client-1', current, next)).rejects.toThrow(
        BadRequestException,
      );
      expect(account.updateMany).not.toHaveBeenCalled();
    });

    it('refuses an account that only uses Google', async () => {
      account.findUnique.mockResolvedValue(row({ passwordHash: null }));
      await expect(
        service.change('client-1', 'rahasia-lama', 'rahasia-baru'),
      ).rejects.toThrow(BadRequestException);
    });

    it('lets only one of two changes at the same time win', async () => {
      account.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.change('client-1', 'rahasia-lama', 'rahasia-baru'),
      ).rejects.toThrow(ConflictException);
      expect(auth.signToken).not.toHaveBeenCalled();
    });
  });

  describe('createReset', () => {
    const admin = { id: 'admin-1', role: 'SUPER_ADMIN' } as never;

    it('stores only a hash, for 30 minutes, and replaces older links', async () => {
      const before = Date.now();
      const { token, expiresAt } = await service.createReset('client-1', admin);

      expect(token.length).toBeGreaterThanOrEqual(43);
      const { data } = lastCall(resets.create);
      expect(data).toEqual({
        clientAccountId: 'client-1',
        tokenHash: sha256(token),
        expiresAt,
        createdById: 'admin-1',
      });
      const minutes = (expiresAt.getTime() - before) / 60_000;
      expect(minutes).toBeGreaterThanOrEqual(30);
      expect(minutes).toBeLessThan(30.5);
      expect(lastCall(resets.updateMany).where).toEqual({
        clientAccountId: 'client-1',
        usedAt: null,
      });
    });

    it('never writes the token to the activity log', async () => {
      const { token } = await service.createReset('client-1', admin);
      expect(logs.record).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(logs.record.mock.calls);
      expect(logged).toContain('admin-1');
      expect(logged).not.toContain(token);
      expect(logged).not.toContain(sha256(token));
    });

    it('answers 404 for an unknown account', async () => {
      account.findUnique.mockResolvedValue(null);
      await expect(service.createReset('nobody', admin)).rejects.toThrow(
        NotFoundException,
      );
    });

    it.each([
      ['without a password', { passwordHash: null }],
      ['that is switched off', { isActive: false }],
    ])('refuses an account %s', async (_, over) => {
      account.findUnique.mockResolvedValue(row(over));
      await expect(service.createReset('client-1', admin)).rejects.toThrow(
        BadRequestException,
      );
      expect(resets.create).not.toHaveBeenCalled();
    });
  });

  describe('reset', () => {
    const link = (over: Data = {}) => ({
      id: 'reset-1',
      clientAccountId: 'client-1',
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      clientAccount: { isActive: true },
      ...over,
    });
    const token = 'x'.repeat(43);

    it('changes the password once and signs every device out', async () => {
      resets.findUnique.mockResolvedValue(link());
      await expect(service.reset(token, 'rahasia-baru')).resolves.toEqual({
        ok: true,
      });

      expect(resets.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tokenHash: sha256(token) } }),
      );
      const [claim] = resets.updateMany.mock.calls[0] as [{ where: Data }];
      expect(claim.where).toMatchObject({ id: 'reset-1', usedAt: null });
      const { data } = lastCall(account.update);
      expect(data.sessionVersion).toEqual({ increment: 1 });
      await expect(
        argon2.verify(data.passwordHash as string, 'rahasia-baru'),
      ).resolves.toBe(true);
    });

    it.each([
      ['unknown', null],
      ['used', link({ usedAt: new Date() })],
      ['expired', link({ expiresAt: new Date(Date.now() - 1) })],
      [
        'of a switched-off account',
        link({ clientAccount: { isActive: false } }),
      ],
    ])('refuses a link that is %s', async (_, found) => {
      resets.findUnique.mockResolvedValue(found);
      await expect(service.reset(token, 'rahasia-baru')).rejects.toThrow(
        BadRequestException,
      );
      expect(account.update).not.toHaveBeenCalled();
    });

    it('refuses the slower of two clicks at the same time', async () => {
      resets.findUnique.mockResolvedValue(link());
      resets.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(service.reset(token, 'rahasia-baru')).rejects.toThrow(
        BadRequestException,
      );
      expect(account.update).not.toHaveBeenCalled();
    });
  });
});
