/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment */
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { JwtModule, JwtService } from '@nestjs/jwt';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from 'database';
import * as argon2 from 'argon2';

import { PrismaService } from '../database/prisma.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';

const prismaMock = {
  user: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

describe('AuthService Integration', () => {
  let service: AuthService;
  let jwtService: JwtService;
  const TEST_SECRET = 'test-only-jwt-secret-do-not-use-in-prod';

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: TEST_SECRET,
          signOptions: { expiresIn: '15m' },
        }),
      ],
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jwtService = module.get<JwtService>(JwtService);

    jest.clearAllMocks();
  });

  describe('Integration Core Path', () => {
    it('should login, verify real argon2 hash, and return a real verifiable JWT', async () => {
      const plainPassword = 'disposable-test-password';
      const passwordHash = await argon2.hash(plainPassword, {
        type: argon2.argon2id,
      });

      // Mock database response
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'user-123',
        email: 'integration@example.com',
        isActive: true,
        passwordHash,
        role: 'ADMIN',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Execute REAL AuthService login
      const result = await service.login({
        email: 'integration@example.com',
        password: plainPassword,
      });

      // Verify the response shape
      expect(result.accessToken).toBeDefined();
      expect(result.user).toBeDefined();
      expect(result.user.id).toBe('user-123');
      expect(result.user.email).toBe('integration@example.com');
      expect(result.user.role).toBe('ADMIN');
      expect((result.user as any).password).toBeUndefined();
      expect((result.user as any).passwordHash).toBeUndefined();
      expect((result.user as any).isActive).toBeUndefined();

      // Verify the real token using the real JwtService and TEST_SECRET
      const decoded = await jwtService.verifyAsync(result.accessToken, {
        secret: TEST_SECRET,
      });

      expect(decoded.sub).toBe('user-123');
      expect(decoded.email).toBe('integration@example.com');
      expect(decoded.role).toBe('ADMIN');
      expect(decoded.iat).toBeDefined();
      expect(decoded.exp).toBeDefined();
    });
  });

  describe('Authentication Failures', () => {
    it('should throw UnauthorizedException for nonexistent user', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.login({ email: 'nonexistent@example.com', password: 'pass' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    });

    it('should throw UnauthorizedException for inactive user', async () => {
      const passwordHash = await argon2.hash('pass', { type: argon2.argon2id });

      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: '1',
        email: 'inactive@example.com',
        isActive: false,
        passwordHash,
        role: 'ADMIN',
      });

      await expect(
        service.login({ email: 'inactive@example.com', password: 'pass' }),
      ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    });

    it('should throw UnauthorizedException for wrong password', async () => {
      const passwordHash = await argon2.hash('correct-pass', {
        type: argon2.argon2id,
      });

      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: '1',
        email: 'wrongpass@example.com',
        isActive: true,
        passwordHash,
        role: 'ADMIN',
      });

      await expect(
        service.login({
          email: 'wrongpass@example.com',
          password: 'wrong-pass',
        }),
      ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
    });
  });

  describe('Super Admin Account Update (Email & Password)', () => {
    it('rejects non-SUPER_ADMIN actors with ForbiddenException', async () => {
      await expect(
        service.updateSuperAdminAccount(
          { id: 'u1', email: 'admin@irvite.id', role: Role.ADMIN },
          { currentPassword: 'secret', newEmail: 'irvite.id@gmail.com' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects wrong currentPassword with UnauthorizedException', async () => {
      const passwordHash = await argon2.hash('correct-secret', {
        type: argon2.argon2id,
      });
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'sa-1',
        email: 'old@gmail.com',
        isActive: true,
        passwordHash,
        role: Role.SUPER_ADMIN,
      });

      await expect(
        service.updateSuperAdminAccount(
          { id: 'sa-1', email: 'old@gmail.com', role: Role.SUPER_ADMIN },
          { currentPassword: 'wrong-secret', newEmail: 'irvite.id@gmail.com' },
        ),
      ).rejects.toThrow(
        new UnauthorizedException('Kata sandi saat ini tidak sesuai.'),
      );
    });

    it('rejects duplicate email owned by another user and no-op requests', async () => {
      const passwordHash = await argon2.hash('correct-secret', {
        type: argon2.argon2id,
      });

      // No-op (same email, no new password)
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'sa-1',
        email: 'old@gmail.com',
        isActive: true,
        passwordHash,
        role: Role.SUPER_ADMIN,
      });
      await expect(
        service.updateSuperAdminAccount(
          { id: 'sa-1', email: 'old@gmail.com', role: Role.SUPER_ADMIN },
          { currentPassword: 'correct-secret', newEmail: 'OLD@gmail.com' },
        ),
      ).rejects.toThrow(BadRequestException);

      // Duplicate email owned by another user
      prismaMock.user.findUnique
        .mockResolvedValueOnce({
          id: 'sa-1',
          email: 'old@gmail.com',
          isActive: true,
          passwordHash,
          role: Role.SUPER_ADMIN,
        })
        .mockResolvedValueOnce({
          id: 'other-user-2',
          email: 'taken@gmail.com',
          isActive: true,
          passwordHash,
          role: Role.ADMIN,
        });

      await expect(
        service.updateSuperAdminAccount(
          { id: 'sa-1', email: 'old@gmail.com', role: Role.SUPER_ADMIN },
          { currentPassword: 'correct-secret', newEmail: 'taken@gmail.com' },
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('updates email and password with Argon2id and issues a fresh JWT token', async () => {
      const oldHash = await argon2.hash('old-password-123', {
        type: argon2.argon2id,
      });

      prismaMock.user.findUnique
        .mockResolvedValueOnce({
          id: 'sa-1',
          email: 'old@gmail.com',
          isActive: true,
          passwordHash: oldHash,
          role: Role.SUPER_ADMIN,
        })
        .mockResolvedValueOnce(null); // new email not taken

      prismaMock.user.update.mockImplementationOnce(
        ({ data }: { data: { email: string; passwordHash: string } }) =>
          Promise.resolve({
            id: 'sa-1',
            email: data.email,
            isActive: true,
            passwordHash: data.passwordHash,
            role: Role.SUPER_ADMIN,
          }),
      );

      const res = await service.updateSuperAdminAccount(
        { id: 'sa-1', email: 'old@gmail.com', role: Role.SUPER_ADMIN },
        {
          currentPassword: 'old-password-123',
          newEmail: '  IRVITE.ID@Gmail.com ',
          newPassword: 'new-strong-password-456',
        },
      );

      expect(res.user).toEqual({
        id: 'sa-1',
        email: 'irvite.id@gmail.com',
        role: Role.SUPER_ADMIN,
      });
      expect((res.user as any).passwordHash).toBeUndefined();

      const updateArg = prismaMock.user.update.mock.calls[0][0].data as {
        email: string;
        passwordHash: string;
      };
      expect(updateArg.email).toBe('irvite.id@gmail.com');
      expect(
        await argon2.verify(updateArg.passwordHash, 'new-strong-password-456'),
      ).toBe(true);

      const decoded = await jwtService.verifyAsync(res.accessToken, {
        secret: TEST_SECRET,
      });
      expect(decoded.sub).toBe('sa-1');
      expect(decoded.email).toBe('irvite.id@gmail.com');
      expect(decoded.role).toBe(Role.SUPER_ADMIN);
    });
  });

  describe('activity log is awaited and never breaks login (P6)', () => {
    async function build(record: jest.Mock) {
      const moduleRef = await Test.createTestingModule({
        imports: [
          JwtModule.register({ secret: TEST_SECRET }),
        ],
        providers: [
          AuthService,
          { provide: PrismaService, useValue: prismaMock },
          { provide: ActivityLogsService, useValue: { record } },
        ],
      }).compile();
      return moduleRef.get<AuthService>(AuthService);
    }

    it('awaits the failed-login audit entry before rejecting', async () => {
      let written = false;
      const record = jest.fn().mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        written = true;
      });
      const svc = await build(record);
      prismaMock.user.findUnique.mockResolvedValueOnce(null);

      await expect(
        svc.login({ email: 'ghost@example.com', password: 'x' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(written).toBe(true);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTH_LOGIN_FAILED' }),
      );
    });

    it('awaits the success audit entry and still logs in when logging fails', async () => {
      const passwordHash = await argon2.hash('pw', { type: argon2.argon2id });
      const record = jest.fn().mockRejectedValue(new Error('db down'));
      const svc = await build(record);
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        email: 'ok@example.com',
        isActive: true,
        passwordHash,
        role: 'ADMIN',
      });

      const result = await svc.login({ email: 'ok@example.com', password: 'pw' });
      expect(result.accessToken).toBeDefined();
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'AUTH_LOGIN_SUCCESS' }),
      );
    });
  });
});
