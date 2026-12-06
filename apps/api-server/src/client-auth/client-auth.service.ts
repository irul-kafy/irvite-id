import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from 'database';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import type {
  ClientGoogleDto,
  ClientLoginDto,
  ClientRegisterDto,
  SaveClientDraftDto,
} from './dto/client-auth.dto';

export interface ClientJwtPayload {
  sub: string;
  type: 'CLIENT';
  name: string;
  phone?: string | null;
  email?: string | null;
}

export function normalizeIndonesianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  if (digits.startsWith('62')) {
    return digits;
  }
  return digits;
}

@Injectable()
export class ClientAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private signClientToken(account: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
  }) {
    const payload: ClientJwtPayload = {
      sub: account.id,
      type: 'CLIENT',
      name: account.name,
      phone: account.phone,
      email: account.email,
    };
    return this.jwtService.sign(payload);
  }

  private sanitizeAccount(account: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    avatarUrl: string | null;
    createdAt: Date;
  }) {
    return {
      id: account.id,
      name: account.name,
      phone: account.phone,
      email: account.email,
      avatarUrl: account.avatarUrl,
      createdAt: account.createdAt,
    };
  }

  async register(dto: ClientRegisterDto) {
    const phone = normalizeIndonesianPhone(dto.phone);
    if (phone.length < 9 || phone.length > 16) {
      throw new BadRequestException('Format nomor HP tidak valid.');
    }

    const existing = await this.prisma.clientAccount.findUnique({
      where: { phone },
    });
    if (existing) {
      throw new ConflictException('Nomor HP sudah terdaftar. Silakan masuk.');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const created = await this.prisma.clientAccount.create({
      data: {
        name: dto.name.trim(),
        phone,
        passwordHash,
      },
    });

    const accessToken = this.signClientToken(created);
    return {
      accessToken,
      client: this.sanitizeAccount(created),
    };
  }

  async login(dto: ClientLoginDto) {
    const phone = normalizeIndonesianPhone(dto.phone);
    const account = await this.prisma.clientAccount.findUnique({
      where: { phone },
    });

    if (!account || !account.isActive || !account.passwordHash) {
      throw new UnauthorizedException('Nomor HP atau kata sandi salah.');
    }

    const valid = await argon2.verify(account.passwordHash, dto.password);
    if (!valid) {
      throw new UnauthorizedException('Nomor HP atau kata sandi salah.');
    }

    const accessToken = this.signClientToken(account);
    return {
      accessToken,
      client: this.sanitizeAccount(account),
    };
  }

  async loginWithGoogle(dto: ClientGoogleDto) {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(dto.idToken)}`,
    );
    if (!res.ok) {
      throw new UnauthorizedException('Token Google tidak valid.');
    }
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: string;
      name?: string;
      picture?: string;
      aud?: string;
    };

    const expectedClientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    if (expectedClientId && info.aud !== expectedClientId) {
      throw new UnauthorizedException('Audience token Google tidak sesuai.');
    }
    if (!info.sub || !info.email) {
      throw new UnauthorizedException('Profil Google tidak lengkap.');
    }

    const normalizedEmail = info.email.trim().toLowerCase();
    let account = await this.prisma.clientAccount.findFirst({
      where: {
        OR: [{ googleSub: info.sub }, { email: normalizedEmail }],
      },
    });

    if (!account) {
      account = await this.prisma.clientAccount.create({
        data: {
          name: info.name?.trim() || normalizedEmail.split('@')[0],
          email: normalizedEmail,
          googleSub: info.sub,
          avatarUrl: info.picture || null,
        },
      });
    } else if (!account.googleSub || !account.avatarUrl) {
      account = await this.prisma.clientAccount.update({
        where: { id: account.id },
        data: {
          googleSub: account.googleSub ?? info.sub,
          avatarUrl: account.avatarUrl ?? info.picture ?? null,
        },
      });
    }

    if (!account.isActive) {
      throw new UnauthorizedException('Akun dinonaktifkan.');
    }

    const accessToken = this.signClientToken(account);
    return {
      accessToken,
      client: this.sanitizeAccount(account),
    };
  }

  async verifyClientToken(token?: string): Promise<ClientJwtPayload> {
    if (!token) {
      throw new UnauthorizedException('Sesi klien tidak ditemukan.');
    }
    try {
      const payload = await this.jwtService.verifyAsync<ClientJwtPayload>(token);
      if (payload?.type !== 'CLIENT' || !payload.sub) {
        throw new UnauthorizedException('Token bukan sesi klien yang valid.');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Sesi klien tidak valid atau kedaluwarsa.');
    }
  }

  async getProfile(clientId: string) {
    const account = await this.prisma.clientAccount.findUnique({
      where: { id: clientId },
    });
    if (!account || !account.isActive) {
      throw new UnauthorizedException('Akun klien tidak ditemukan.');
    }
    return this.sanitizeAccount(account);
  }

  async listDrafts(clientId: string) {
    return this.prisma.clientDraft.findMany({
      where: { clientAccountId: clientId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async saveDraft(clientId: string, dto: SaveClientDraftDto) {
    if (dto.id) {
      const existing = await this.prisma.clientDraft.findFirst({
        where: { id: dto.id, clientAccountId: clientId },
      });
      if (!existing) {
        throw new NotFoundException('Draft tidak ditemukan.');
      }
      return this.prisma.clientDraft.update({
        where: { id: existing.id },
        data: {
          title: dto.title.trim(),
          customConfig: (dto.customConfig ?? undefined) as Prisma.InputJsonValue | undefined,
          customData: (dto.customData ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    }

    return this.prisma.clientDraft.create({
      data: {
        clientAccountId: clientId,
        baseTemplateId: dto.baseTemplateId ?? null,
        templateSlug: dto.templateSlug,
        title: dto.title.trim(),
        themeCode: dto.themeCode,
        customConfig: (dto.customConfig ?? undefined) as Prisma.InputJsonValue | undefined,
        customData: (dto.customData ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async deleteDraft(clientId: string, draftId: string) {
    const existing = await this.prisma.clientDraft.findFirst({
      where: { id: draftId, clientAccountId: clientId },
    });
    if (!existing) {
      throw new NotFoundException('Draft tidak ditemukan.');
    }
    await this.prisma.clientDraft.delete({ where: { id: existing.id } });
    return { deleted: true };
  }
}
