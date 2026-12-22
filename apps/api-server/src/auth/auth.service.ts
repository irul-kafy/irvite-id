import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from 'database';
import { LoginDto } from './dto/login.dto';
import { UpdateSuperAdminAccountDto } from './dto/update-superadmin-account.dto';
import type { AuthenticatedUser } from './types/authenticated-user.type';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { recordActivitySafely } from '../common/safe-activity-log';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    @Optional() private readonly activityLogs?: ActivityLogsService,
  ) {}

  async login(loginDto: LoginDto) {
    const normalizedEmail = loginDto.email.trim().toLowerCase();

    let user: import('@prisma/client').User | null = null;

    user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.isActive) {
      await recordActivitySafely(this.activityLogs, {
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: normalizedEmail,
        metadata: { attemptedEmail: normalizedEmail },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await argon2.verify(
      user.passwordHash,
      loginDto.password,
    );
    if (!isPasswordValid) {
      await recordActivitySafely(this.activityLogs, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        metadata: { attemptedEmail: normalizedEmail },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    await recordActivitySafely(this.activityLogs, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email },
    });

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    };
  }

  async updateSuperAdminAccount(
    actor: AuthenticatedUser,
    dto: UpdateSuperAdminAccountDto,
  ) {
    if (!actor || actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang dapat memperbarui pengaturan akun utama.',
      );
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: actor.id },
    });

    if (!dbUser || !dbUser.isActive) {
      throw new UnauthorizedException('Sesi pengguna tidak lagi valid.');
    }

    if (dbUser.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang dapat memperbarui pengaturan akun utama.',
      );
    }

    const isCurrentPasswordValid = await argon2.verify(
      dbUser.passwordHash,
      dto.currentPassword,
    );

    if (!isCurrentPasswordValid) {
      await recordActivitySafely(this.activityLogs, {
        actorUserId: dbUser.id,
        actorRole: dbUser.role,
        action: 'SUPER_ADMIN_ACCOUNT_UPDATE_FAILED',
        entityType: 'User',
        entityId: dbUser.id,
        metadata: { reason: 'INVALID_CURRENT_PASSWORD' },
      });
      throw new UnauthorizedException('Kata sandi saat ini tidak sesuai.');
    }

    const normalizedNewEmail =
      typeof dto.newEmail === 'string' && dto.newEmail.trim() !== ''
        ? dto.newEmail.trim().toLowerCase()
        : undefined;

    const emailChanged =
      Boolean(normalizedNewEmail) && normalizedNewEmail !== dbUser.email;
    const passwordChanged =
      typeof dto.newPassword === 'string' && dto.newPassword.length > 0;

    if (!emailChanged && !passwordChanged) {
      throw new BadRequestException(
        'Masukkan alamat email baru yang berbeda atau kata sandi baru.',
      );
    }

    if (emailChanged && normalizedNewEmail) {
      const existingByEmail = await this.prisma.user.findUnique({
        where: { email: normalizedNewEmail },
      });
      if (existingByEmail && existingByEmail.id !== dbUser.id) {
        throw new ConflictException(
          'Alamat email tersebut sudah digunakan oleh akun lain.',
        );
      }
    }

    const updateData: Prisma.UserUpdateInput = {};
    if (emailChanged && normalizedNewEmail) {
      updateData.email = normalizedNewEmail;
    }
    if (passwordChanged && dto.newPassword) {
      updateData.passwordHash = await argon2.hash(dto.newPassword, {
        type: argon2.argon2id,
      });
    }

    let updatedUser: import('@prisma/client').User;
    try {
      updatedUser = await this.prisma.user.update({
        where: { id: dbUser.id },
        data: updateData,
      });
    } catch (err: unknown) {
      if (
        (err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002') ||
        (err &&
          typeof err === 'object' &&
          (err as { code?: string }).code === 'P2002')
      ) {
        throw new ConflictException(
          'Alamat email tersebut sudah digunakan oleh akun lain.',
        );
      }
      throw err;
    }

    await recordActivitySafely(this.activityLogs, {
      actorUserId: updatedUser.id,
      actorRole: updatedUser.role,
      action: 'SUPER_ADMIN_ACCOUNT_UPDATED',
      entityType: 'User',
      entityId: updatedUser.id,
      metadata: {
        emailChanged,
        ...(emailChanged
          ? { previousEmail: dbUser.email, newEmail: updatedUser.email }
          : {}),
        passwordChanged,
      },
    });

    const accessToken = await this.jwtService.signAsync({
      sub: updatedUser.id,
      email: updatedUser.email,
      role: updatedUser.role,
    });

    return {
      accessToken,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
      },
    };
  }
}
