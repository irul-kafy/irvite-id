import { createHash, randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { recordActivitySafely } from '../common/safe-activity-log';
import { PrismaService } from '../database/prisma.service';
import { ClientAuthService } from './client-auth.service';

export const RESET_LINK_MINUTES = 30;

const hashPassword = (password: string) =>
  argon2.hash(password, { type: argon2.argon2id });

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/**
 * Changing a client's password. Every change raises the session version, so all
 * devices that were signed in before have to sign in again.
 */
@Injectable()
export class ClientPasswordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clientAuth: ClientAuthService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  async change(clientId: string, currentPassword: string, newPassword: string) {
    const account = await this.prisma.clientAccount.findUnique({
      where: { id: clientId },
    });
    if (!account?.passwordHash) {
      throw new BadRequestException(
        'Akun ini masuk lewat Google dan tidak memakai kata sandi.',
      );
    }
    if (!(await argon2.verify(account.passwordHash, currentPassword))) {
      throw new BadRequestException('Kata sandi lama salah.');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'Kata sandi baru harus berbeda dari kata sandi lama.',
      );
    }

    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.clientAccount.updateMany({
        where: { id: clientId, sessionVersion: account.sessionVersion },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
      if (count === 0) {
        throw new ConflictException(
          'Kata sandi baru saja diganti dari perangkat lain. Silakan masuk lagi.',
        );
      }
      await tx.clientPasswordReset.updateMany({
        where: { clientAccountId: clientId, usedAt: null },
        data: { usedAt: new Date() },
      });
    });
    await recordActivitySafely(this.activityLogs, {
      action: 'CLIENT_PASSWORD_CHANGED',
      entityType: 'ClientAccount',
      entityId: clientId,
      metadata: { by: 'client' },
    });

    return {
      accessToken: this.clientAuth.signToken({
        ...account,
        sessionVersion: account.sessionVersion + 1,
      }),
    };
  }

  /** The token is only in this answer: the database keeps its hash. */
  async createReset(
    clientId: string,
    actor: Pick<AuthenticatedUser, 'id' | 'role'>,
  ) {
    const account = await this.prisma.clientAccount.findUnique({
      where: { id: clientId },
    });
    if (!account) throw new NotFoundException('Akun klien tidak ditemukan.');
    if (!account.isActive) {
      throw new BadRequestException(
        'Akun ini nonaktif. Aktifkan dulu sebelum membuat link.',
      );
    }
    if (!account.passwordHash) {
      throw new BadRequestException(
        'Akun ini masuk lewat Google dan tidak memakai kata sandi.',
      );
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + RESET_LINK_MINUTES * 60_000);
    await this.prisma.$transaction(async (tx) => {
      await tx.clientPasswordReset.updateMany({
        where: { clientAccountId: clientId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.clientPasswordReset.create({
        data: {
          clientAccountId: clientId,
          tokenHash: hashToken(token),
          expiresAt,
          createdById: actor.id,
        },
      });
    });
    await recordActivitySafely(this.activityLogs, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'CLIENT_PASSWORD_RESET_CREATED',
      entityType: 'ClientAccount',
      entityId: clientId,
      metadata: { clientName: account.name },
    });
    return { token, expiresAt };
  }

  async reset(token: string, newPassword: string) {
    const invalid = () =>
      new BadRequestException(
        'Link ini sudah tidak berlaku. Minta link baru ke admin.',
      );
    const link = await this.prisma.clientPasswordReset.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { clientAccount: { select: { isActive: true } } },
    });
    if (
      !link ||
      link.usedAt ||
      link.expiresAt.getTime() <= Date.now() ||
      !link.clientAccount.isActive
    ) {
      throw invalid();
    }

    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.clientPasswordReset.updateMany({
        where: { id: link.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (count === 0) throw invalid();
      await tx.clientAccount.update({
        where: { id: link.clientAccountId },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
    });
    await recordActivitySafely(this.activityLogs, {
      action: 'CLIENT_PASSWORD_RESET_USED',
      entityType: 'ClientAccount',
      entityId: link.clientAccountId,
      metadata: { by: 'client' },
    });
    return { ok: true as const };
  }
}
