import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from 'database';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import type { ClientSession } from './client-session.guard';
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
  /** Session version of the account when the token was made. */
  ver?: number;
}

const GOOGLE_ID_TOKEN_ISSUERS = new Set([
  'accounts.google.com',
  'https://accounts.google.com',
]);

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

  signToken(account: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    sessionVersion: number;
  }) {
    const payload: ClientJwtPayload = {
      sub: account.id,
      type: 'CLIENT',
      name: account.name,
      phone: account.phone,
      email: account.email,
      ver: account.sessionVersion,
    };
    return this.jwtService.sign(payload);
  }

  private sanitizeAccount(account: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    avatarUrl: string | null;
    passwordHash: string | null;
    createdAt: Date;
  }) {
    return {
      id: account.id,
      name: account.name,
      phone: account.phone,
      email: account.email,
      avatarUrl: account.avatarUrl,
      hasPassword: account.passwordHash !== null,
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

    const accessToken = this.signToken(created);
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

    const accessToken = this.signToken(account);
    return {
      accessToken,
      client: this.sanitizeAccount(account),
    };
  }

  async loginWithGoogle(dto: ClientGoogleDto) {
    // Fail closed: without our own client id we cannot check the audience,
    // and any Google ID token minted for another app would be accepted.
    const expectedClientId = this.configService
      .get<string>('GOOGLE_CLIENT_ID')
      ?.trim();
    if (!expectedClientId) {
      throw new ServiceUnavailableException(
        'Login Google belum dikonfigurasi. Gunakan No. HP & Kata Sandi.',
      );
    }

    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(dto.idToken)}`,
    );
    if (!res.ok) {
      throw new UnauthorizedException('Token Google tidak valid.');
    }
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
      aud?: string;
      iss?: string;
    };

    if (info.aud !== expectedClientId) {
      throw new UnauthorizedException('Audience token Google tidak sesuai.');
    }
    if (!info.iss || !GOOGLE_ID_TOKEN_ISSUERS.has(info.iss)) {
      throw new UnauthorizedException('Penerbit token Google tidak sesuai.');
    }
    if (!info.sub || !info.email) {
      throw new UnauthorizedException('Profil Google tidak lengkap.');
    }
    // Only a verified Google email may sign in or be linked to an existing
    // account by email.
    if (info.email_verified !== true && info.email_verified !== 'true') {
      throw new UnauthorizedException('Email Google belum terverifikasi.');
    }

    const normalizedEmail = info.email.trim().toLowerCase();
    let account =
      (await this.prisma.clientAccount.findFirst({
        where: { googleSub: info.sub },
      })) ??
      (await this.prisma.clientAccount.findFirst({
        where: { email: normalizedEmail },
      }));

    if (account?.googleSub && account.googleSub !== info.sub) {
      // The email already belongs to an account bound to another Google user.
      throw new UnauthorizedException(
        'Email ini sudah terhubung dengan akun Google lain.',
      );
    }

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

    const accessToken = this.signToken(account);
    return {
      accessToken,
      client: this.sanitizeAccount(account),
    };
  }

  /**
   * The account behind a token, checked against the database on every request, so
   * switching an account off or changing its password works at once.
   */
  async resolveSession(token?: string): Promise<ClientSession> {
    const ended = () =>
      new UnauthorizedException('Silakan masuk dulu ke akun Anda.');
    if (!token) throw ended();
    const payload = await this.jwtService
      .verifyAsync<ClientJwtPayload>(token)
      .catch(() => null);
    if (payload?.type !== 'CLIENT' || !payload.sub) throw ended();

    const account = await this.prisma.clientAccount.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, isActive: true, sessionVersion: true },
    });
    // Tokens from before session versions carry none: they are version 0.
    if (!account?.isActive || account.sessionVersion !== (payload.ver ?? 0)) {
      throw ended();
    }
    return { id: account.id, name: account.name };
  }

  // Only what the client may see: no notes, phone numbers or event contents.
  async listOrders(clientId: string) {
    const orders = await this.prisma.order.findMany({
      where: { clientAccountId: clientId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        referenceCode: true,
        packageCode: true,
        priceAmount: true,
        status: true,
        createdAt: true,
        event: { select: { title: true } },
      },
    });
    return orders.map(({ event, ...order }) => ({
      ...order,
      // Public orders name their event "... (Draf Klien #IRV-…)" for the admin.
      title: event?.title.replace(/\s*\(Draf Klien #[^)]*\)\s*$/, '') ?? null,
    }));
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

  // Without the contents: drafts carry photos, and all of them in one reply would
  // pass Vercel's 4.5 MB limit. getDraft returns one with everything.
  async listDrafts(clientId: string) {
    return this.prisma.clientDraft.findMany({
      where: { clientAccountId: clientId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        baseTemplateId: true,
        templateSlug: true,
        title: true,
        themeCode: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getDraft(clientId: string, draftId: string) {
    const draft = await this.prisma.clientDraft.findFirst({
      where: { id: draftId, clientAccountId: clientId },
    });
    if (!draft) {
      throw new NotFoundException('Draft tidak ditemukan.');
    }
    return draft;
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
