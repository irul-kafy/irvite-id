import * as crypto from 'crypto';
import { WalkInCheckInDto } from './dto/walk-in-check-in.dto';
import {
  OfflineSnapshotResponse,
  OfflineGuestSnapshotItem,
} from './dto/offline-snapshot.dto';
import { SyncAttendanceBatchDto } from './dto/sync-attendance.dto';
import { isPublicInvitationExpired } from '../invitations/public-invitation-expiry';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { Role } from 'database';
import { Prisma, Event, StaffEvent } from '@prisma/client';
import { ReportsService } from '../reports/reports.service';
import { ExportQueryDto } from '../reports/dto/export-query.dto';
import { parseOrThrowGuestCategory } from '../guests/utils/guest-category';
import { isOrderQrCheckInEnabled } from '../orders/packages';
import { CLIENT_ACTOR, eventScope, isReadOnly } from '../events/event-access';

type EventWithStaff = Event & { staffEvents: StaffEvent[] };

export type AttendanceCheckInStatus = 'NOT_CHECKED_IN' | 'PARTIAL' | 'COMPLETE';
export type ScannerSource = 'STAFF' | 'FAMILY';

export interface SyncOpTransactionMeta {
  id: string;
  eventId: string;
  opType: string;
  deviceId: string | null;
  scannedById: string | null;
  clientTimestamp: Date;
}

const GOOGLE_APPS_SCRIPT_EXEC_PATH_REGEX =
  /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

export function validateGoogleSheetWebhookUrl(rawUrl: string): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    throw new BadRequestException(
      'Tautan Webhook Google Sheets belum diatur atau tidak valid. Silakan simpan tautan terlebih dahulu.',
    );
  }

  if (trimmed.includes('docs.google.com/spreadsheets')) {
    throw new BadRequestException(
      'Tautan yang dimasukkan adalah link dokumen Google Sheets biasa, bukan URL Webhook Apps Script. Silakan ikuti panduan pembuatan Web App di modal integrasi.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException(
      'Format URL Webhook Google Sheets tidak valid.',
    );
  }

  if (parsed.protocol !== 'https:') {
    throw new BadRequestException(
      'URL Webhook Google Sheets wajib menggunakan protokol HTTPS.',
    );
  }

  if (parsed.username || parsed.password || parsed.port) {
    throw new BadRequestException(
      'URL Webhook Google Sheets tidak boleh menyertakan kredensial atau port khusus.',
    );
  }

  if (parsed.hostname.toLowerCase() !== 'script.google.com') {
    throw new BadRequestException(
      'Host URL Webhook tidak diizinkan. Hanya domain resmi script.google.com yang diperbolehkan.',
    );
  }

  if (parsed.pathname.endsWith('/dev') || trimmed.includes('/dev')) {
    throw new BadRequestException(
      'URL yang Anda masukkan adalah URL pengujian internal Google (.../dev) yang selalu meminta login (HTTP 401). Silakan gunakan URL Deployment resmi yang berakhiran ".../exec". (Buka Apps Script > Deploy > New deployment > Web app > Who has access: Anyone > Deploy).',
    );
  }

  if (!GOOGLE_APPS_SCRIPT_EXEC_PATH_REGEX.test(parsed.pathname)) {
    throw new BadRequestException(
      'Path URL Webhook Google Sheets tidak valid. Gunakan URL Web App resmi dengan format https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec.',
    );
  }

  return parsed.toString();
}

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly reportsService: ReportsService,
  ) {}

  private async authorizeEvent(
    eventId: string,
    userId: string,
  ): Promise<EventWithStaff> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
    });

    if (!user || !user.isActive) {
      throw new NotFoundException('Event not found'); // Opaque error for inactive/non-existent
    }

    const event = await this.db.event.findUnique({
      where: { id: eventId },
      include: {
        staffEvents: {
          where: { userId },
        },
      },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    let authorized = false;
    if (user.role === Role.SUPER_ADMIN) {
      authorized = true;
    } else if (user.role === Role.ADMIN && event.userId === userId) {
      authorized = true;
    } else if (user.role === Role.STAFF && event.staffEvents.length > 0) {
      authorized = true;
    }

    if (!authorized) {
      throw new NotFoundException('Event not found'); // Opaque error
    }

    if (event.status !== 'PUBLISHED') {
      throw new ConflictException('Event is not PUBLISHED');
    }

    if (
      event.eventDate &&
      isPublicInvitationExpired(event.eventDate, new Date(), event.activeUntil)
    ) {
      throw new ConflictException('Event has expired');
    }

    const eventOrder =
      (
        event as {
          order?: { packageCode?: string | null; options?: unknown } | null;
        }
      ).order !== undefined
        ? (
            event as {
              order?: { packageCode?: string | null; options?: unknown } | null;
            }
          ).order
        : typeof (this.db as { order?: { findUnique?: unknown } }).order
              ?.findUnique === 'function'
          ? await this.db.order
              .findUnique({
                where: { eventId },
                select: { packageCode: true, options: true },
              })
              .catch(() => null)
          : null;

    if (eventOrder && !isOrderQrCheckInEnabled(eventOrder)) {
      throw new ForbiddenException(
        'Fitur Scanner & QR Check-in tidak aktif untuk paket Undangan Digital. Silakan upgrade ke paket Buku Tamu Digital.',
      );
    }

    return event;
  }

  async exportAttendanceReport(
    eventId: string,
    currentUserId: string,
    role: Role,
    query: ExportQueryDto,
  ) {
    if (role === Role.STAFF) {
      throw new ForbiddenException(
        'Staff is not authorized to export attendance reports',
      );
    }

    const whereScope: Prisma.EventWhereInput =
      role === Role.SUPER_ADMIN
        ? { id: eventId }
        : { id: eventId, userId: currentUserId };

    const event = await this.db.event.findFirst({
      where: whereScope,
      select: {
        id: true,
        title: true,
        slug: true,
        eventDate: true,
        locationDetails: true,
        status: true,
      },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    return this.reportsService.exportAttendanceReport(eventId, event, query);
  }

  async getPostEventReport(eventId: string, currentUserId: string, role: Role) {
    if (role === Role.STAFF) {
      throw new ForbiddenException(
        'Staff is not authorized to export post-event reports',
      );
    }

    const event = await this.db.event.findUnique({
      where: { id: eventId },
      select: { id: true, userId: true },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (
      role !== Role.SUPER_ADMIN &&
      !(role === Role.ADMIN && event.userId === currentUserId)
    ) {
      throw new ForbiddenException(
        'You are not authorized to export reports for this event',
      );
    }

    return this.reportsService.generatePostEventReport(eventId);
  }

  /**
   * Builds a safe, display-only event banner summary for the scanner bottom sheet.
   * Uses the event's template cover (previewImageUrl) and couple names from content.
   * Never throws: banner data is optional and must not block attendance resolution.
   */
  private async buildEventBanner(event: Event | null | undefined) {
    if (!event) return null;
    const content =
      event.content &&
      typeof event.content === 'object' &&
      !Array.isArray(event.content)
        ? (event.content as Record<string, unknown>)
        : {};
    const pick = (key: string): string | null => {
      const v = content[key];
      return typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null;
    };

    let coverImageUrl: string | null = null;
    let templateName: string | null = null;
    if (event.templateId) {
      try {
        const template = await this.db.template.findUnique({
          where: { id: event.templateId },
          select: { name: true, previewImageUrl: true },
        });
        coverImageUrl = template?.previewImageUrl || null;
        templateName = template?.name || null;
      } catch {
        coverImageUrl = null;
        templateName = null;
      }
    }

    return {
      title: event.title,
      eventDate: event.eventDate,
      locationDetails: event.locationDetails ?? null,
      partnerOneName: pick('partnerOneName'),
      partnerTwoName: pick('partnerTwoName'),
      templateName,
      coverImageUrl,
    };
  }

  private async authorizeFamilyScanner(eventId: string, clientId: string) {
    const event = await this.db.event.findFirst({
      where: eventScope(eventId, clientId, CLIENT_ACTOR),
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (event.status !== 'PUBLISHED') {
      throw new ForbiddenException(
        'Scanner keluarga hanya dapat digunakan pada acara yang sudah tayang.',
      );
    }
    if (isReadOnly(event)) {
      throw new ForbiddenException(
        'Acara ini sudah diarsipkan atau masa aktifnya berakhir.',
      );
    }
    if (!event.familyScannerEnabled) {
      throw new ForbiddenException(
        'Scanner keluarga belum dibuka atau sudah ditutup oleh admin.',
      );
    }
    return event;
  }

  async resolve(eventId: string, userId: string, _role: Role, code: string) {
    const authorizedEvent = await this.authorizeEvent(eventId, userId);
    return this.resolveCore(authorizedEvent, code, true);
  }

  async resolveForClient(eventId: string, clientId: string, code: string) {
    const authorizedEvent = await this.authorizeFamilyScanner(
      eventId,
      clientId,
    );
    return this.resolveCore(authorizedEvent, code, false);
  }

  private async resolveCore(
    authorizedEvent: Event,
    code: string,
    includeStaffIds: boolean,
  ) {
    const eventId = authorizedEvent.id;

    const invitation = await this.db.invitation.findUnique({
      where: { uniqueCode: code },
      include: {
        guest: true,
        attendances: {
          include: {
            checkIns: {
              orderBy: { scannedAt: 'desc' },
            },
          },
        },
      },
    });

    if (
      !invitation ||
      !invitation.guest ||
      invitation.guest.eventId !== eventId
    ) {
      throw new NotFoundException('Invitation not found for this event');
    }

    const attendance = invitation.attendances?.[0] || null;
    const maxPax = invitation.guest.maxPax;
    const alreadyScanned = attendance ? attendance.scannedPax : 0;
    const remainingPax = Math.max(0, maxPax - alreadyScanned);

    let status: AttendanceCheckInStatus;
    if (alreadyScanned === 0) {
      status = 'NOT_CHECKED_IN';
    } else if (alreadyScanned < maxPax) {
      status = 'PARTIAL';
    } else {
      status = 'COMPLETE';
    }

    const result = status === 'COMPLETE' ? 'ALREADY_CHECKED_IN' : 'READY';

    let rsvpResponse = 'PENDING';
    if (invitation.status === 'RSVP_YES') rsvpResponse = 'YES';
    else if (invitation.status === 'RSVP_NO') rsvpResponse = 'NO';

    const eventBanner = await this.buildEventBanner(authorizedEvent);

    return {
      result,
      status,
      scannedPax: alreadyScanned,
      remainingPax,
      event: eventBanner,
      guest: {
        id: invitation.guest.id,
        name: invitation.guest.name,
        maxPax,
        category: invitation.guest.category ?? null,
        customGreeting: invitation.guest.customGreeting ?? null,
        tableNumber: invitation.guest.tableNumber ?? null,
      },
      rsvp: {
        response: rsvpResponse,
        pax: rsvpResponse === 'YES' ? invitation.rsvpPax : null,
      },
      attendance: attendance
        ? {
            scannedPax: attendance.scannedPax,
            scannedAt: attendance.scannedAt,
          }
        : null,
      checkIns: attendance?.checkIns
        ? attendance.checkIns.map((ci) => ({
            id: ci.id,
            scannedPax: ci.scannedPax,
            scannedAt: ci.scannedAt,
            scannerSource:
              (ci as { scannerSource?: string }).scannerSource || 'STAFF',
            ...(includeStaffIds ? { scannedById: ci.scannedById } : {}),
          }))
        : [],
    };
  }

  async checkIn(
    eventId: string,
    userId: string,
    _role: Role,
    code: string,
    pax: number,
    syncOp?: SyncOpTransactionMeta,
  ) {
    await this.authorizeEvent(eventId, userId);
    return this.checkInCore(eventId, userId, 'STAFF', code, pax, syncOp);
  }

  async checkInForClient(
    eventId: string,
    clientId: string,
    code: string,
    pax: number,
    syncOp?: SyncOpTransactionMeta,
  ) {
    await this.authorizeFamilyScanner(eventId, clientId);
    return this.checkInCore(eventId, null, 'FAMILY', code, pax, syncOp);
  }

  private async checkInCore(
    eventId: string,
    userId: string | null,
    scannerSource: ScannerSource,
    code: string,
    pax: number,
    syncOp?: SyncOpTransactionMeta,
  ) {
    if (pax < 1) {
      throw new BadRequestException('Pax must be at least 1');
    }

    const invitation = await this.db.invitation.findUnique({
      where: { uniqueCode: code },
      include: { guest: true },
    });

    if (
      !invitation ||
      !invitation.guest ||
      invitation.guest.eventId !== eventId
    ) {
      throw new NotFoundException('Invitation not found for this event');
    }

    const maxPax = invitation.guest.maxPax;
    if (pax > maxPax) {
      throw new BadRequestException('Pax exceeds maximum allowed');
    }

    const result = await this.executeAtomicCheckIn(
      invitation.id,
      eventId,
      userId,
      scannerSource,
      pax,
      maxPax,
      syncOp,
    );

    if (result.result === 'CHECKED_IN') {
      void this.dispatchGoogleSheetSync(
        eventId,
        {
          id: invitation.guest.id,
          name: invitation.guest.name,
          category: invitation.guest.category || 'REGULAR',
          maxPax: invitation.guest.maxPax,
        },
        pax,
        result.scannedPax,
        maxPax,
        result.remainingPax,
        result.status,
        userId,
        scannerSource,
      ).catch((err: unknown) => this.warnSheetSyncFailure(err));
    }

    return {
      ...result,
      guest: {
        name: invitation.guest.name,
        maxPax: invitation.guest.maxPax,
        category: invitation.guest.category ?? null,
        tableNumber: invitation.guest.tableNumber ?? null,
      },
    };
  }

  async walkInCheckIn(
    eventId: string,
    userId: string,
    _role: Role,
    dto: WalkInCheckInDto,
    syncOp?: SyncOpTransactionMeta,
  ) {
    await this.authorizeEvent(eventId, userId);
    return this.walkInCheckInCore(eventId, userId, 'STAFF', dto, syncOp);
  }

  async walkInCheckInForClient(
    eventId: string,
    clientId: string,
    dto: WalkInCheckInDto,
    syncOp?: SyncOpTransactionMeta,
  ) {
    await this.authorizeFamilyScanner(eventId, clientId);
    return this.walkInCheckInCore(eventId, null, 'FAMILY', dto, syncOp);
  }

  private async walkInCheckInCore(
    eventId: string,
    userId: string | null,
    scannerSource: ScannerSource,
    dto: WalkInCheckInDto,
    syncOp?: SyncOpTransactionMeta,
  ) {
    const cleanName = (dto.name || '').trim();
    if (!cleanName) {
      throw new BadRequestException('Nama tamu dadakan tidak boleh kosong');
    }
    const pax = Math.max(1, dto.pax || 1);
    const rawCategory =
      typeof dto.category === 'string' ? dto.category.trim() : '';
    const category = rawCategory
      ? parseOrThrowGuestCategory(rawCategory)
      : 'ON_THE_SPOT';
    const tableNumber = dto.tableNumber ? dto.tableNumber.trim() : null;

    const txResult = await this.db.$transaction(async (tx) => {
      const guest = await tx.guest.create({
        data: {
          eventId,
          name: cleanName,
          category,
          maxPax: pax,
          tableNumber,
          isWalkIn: true,
        },
      });

      const uniqueCode = crypto.randomBytes(16).toString('base64url');
      const invitation = await tx.invitation.create({
        data: {
          eventId,
          guestId: guest.id,
          uniqueCode,
          status: 'PENDING',
          rsvpPax: null,
        },
      });

      const now = new Date();
      const createdAttendance = await tx.attendance.create({
        data: {
          invitationId: invitation.id,
          eventId,
          scannedById: userId,
          scannerSource,
          scannedPax: pax,
          scannedAt: now,
          status: 'VALID',
        },
      });

      await tx.attendanceCheckIn.create({
        data: {
          attendanceId: createdAttendance.id,
          scannedById: userId,
          scannerSource,
          scannedPax: pax,
          scannedAt: now,
        },
      });

      const walkInRes = {
        result: 'CHECKED_IN' as const,
        status: 'COMPLETE' as const,
        scannedPax: pax,
        maxPax: pax,
        remainingPax: 0,
        deltaPax: pax,
        guest: {
          id: guest.id,
          name: guest.name,
          category: guest.category,
          tableNumber: guest.tableNumber,
          maxPax: guest.maxPax,
        },
        attendance: {
          scannedPax: pax,
          scannedAt: now.toISOString(),
        },
      };

      if (syncOp) {
        await tx.offlineSyncOp.create({
          data: {
            id: syncOp.id,
            eventId: syncOp.eventId,
            opType: syncOp.opType,
            status: 'APPLIED',
            deviceId: syncOp.deviceId,
            scannedById: syncOp.scannedById,
            clientTimestamp: syncOp.clientTimestamp,
            details: JSON.stringify(walkInRes),
          },
        });
      }

      return walkInRes;
    });

    void this.dispatchGoogleSheetSync(
      eventId,
      {
        id: txResult.guest.id,
        name: txResult.guest.name,
        category: txResult.guest.category || 'ON_THE_SPOT',
        maxPax: txResult.guest.maxPax,
      },
      pax,
      pax,
      pax,
      0,
      'COMPLETE',
      userId,
      scannerSource,
    ).catch((err: unknown) => this.warnSheetSyncFailure(err));

    return txResult;
  }

  async undoCheckIn(
    eventId: string,
    userId: string,
    _role: Role,
    code?: string,
    invitationId?: string,
    guestId?: string,
    syncOp?: SyncOpTransactionMeta,
  ) {
    await this.authorizeEvent(eventId, userId);
    return this.undoCheckInCore(
      eventId,
      userId,
      'STAFF',
      code,
      invitationId,
      guestId,
      syncOp,
    );
  }

  async undoCheckInForClient(
    eventId: string,
    clientId: string,
    code?: string,
    invitationId?: string,
    guestId?: string,
    syncOp?: SyncOpTransactionMeta,
  ) {
    await this.authorizeFamilyScanner(eventId, clientId);
    return this.undoCheckInCore(
      eventId,
      null,
      'FAMILY',
      code,
      invitationId,
      guestId,
      syncOp,
    );
  }

  private async undoCheckInCore(
    eventId: string,
    userId: string | null,
    scannerSource: ScannerSource,
    code?: string,
    invitationId?: string,
    guestId?: string,
    syncOp?: SyncOpTransactionMeta,
  ) {
    let invitation: {
      id: string;
      guest: {
        id: string;
        name: string;
        category: string;
        maxPax: number;
        eventId: string;
        isWalkIn?: boolean;
      };
    } | null = null;

    if (code && typeof code === 'string' && code.trim()) {
      invitation = await this.db.invitation.findUnique({
        where: { uniqueCode: code.trim() },
        include: { guest: true },
      });
    } else if (invitationId && typeof invitationId === 'string') {
      invitation = await this.db.invitation.findUnique({
        where: { id: invitationId },
        include: { guest: true },
      });
    } else if (guestId && typeof guestId === 'string') {
      invitation = await this.db.invitation.findFirst({
        where: { guestId, eventId },
        include: { guest: true },
      });
    } else {
      throw new BadRequestException(
        'Kode undangan, invitationId, atau guestId diperlukan untuk mengurungkan check-in.',
      );
    }

    if (
      !invitation ||
      !invitation.guest ||
      invitation.guest.eventId !== eventId
    ) {
      throw new NotFoundException(
        'Data undangan tidak ditemukan untuk acara ini',
      );
    }

    const attendance = await this.db.attendance.findUnique({
      where: { invitationId: invitation.id },
      include: {
        checkIns: {
          orderBy: { scannedAt: 'desc' },
        },
      },
    });

    if (!attendance || attendance.scannedPax <= 0) {
      throw new BadRequestException(
        'Tamu ini belum memiliki riwayat kehadiran untuk diurungkan',
      );
    }

    const maxPax = invitation.guest.maxPax;
    const isWalkInGuest = Boolean(invitation.guest.isWalkIn);

    const rollbackResult = await this.db.$transaction(async (tx) => {
      const checkIns = await tx.attendanceCheckIn.findMany({
        where: { attendanceId: attendance.id },
        orderBy: { scannedAt: 'desc' },
      });

      let rolledBackPax = 0;
      let undoRes: {
        result: 'UNDONE';
        rolledBackPax: number;
        scannedPax: number;
        remainingPax: number;
        status: AttendanceCheckInStatus;
        walkInDeleted: boolean;
      };

      if (checkIns.length > 0) {
        const latest = checkIns[0];
        rolledBackPax = latest.scannedPax;
        await tx.attendanceCheckIn.delete({
          where: { id: latest.id },
        });

        const remainingCheckIns = checkIns.slice(1);
        const newScannedPax = remainingCheckIns.reduce(
          (sum, c) => sum + c.scannedPax,
          0,
        );

        if (newScannedPax <= 0) {
          await tx.attendance.delete({
            where: { id: attendance.id },
          });
          if (isWalkInGuest) {
            await tx.invitation.delete({
              where: { id: invitation.id },
            });
            await tx.guest.delete({
              where: { id: invitation.guest.id },
            });
          }
          undoRes = {
            result: 'UNDONE' as const,
            rolledBackPax,
            scannedPax: 0,
            remainingPax: maxPax,
            status: 'NOT_CHECKED_IN',
            walkInDeleted: isWalkInGuest,
          };
        } else {
          const prevLatest = remainingCheckIns[0];
          await tx.attendance.update({
            where: { id: attendance.id },
            data: {
              scannedPax: newScannedPax,
              scannedAt: prevLatest.scannedAt,
              scannedById: prevLatest.scannedById,
              scannerSource:
                (prevLatest as { scannerSource?: string }).scannerSource ||
                'STAFF',
            },
          });
          undoRes = {
            result: 'UNDONE' as const,
            rolledBackPax,
            scannedPax: newScannedPax,
            remainingPax: Math.max(0, maxPax - newScannedPax),
            status: 'PARTIAL',
            walkInDeleted: false,
          };
        }
      } else {
        rolledBackPax = attendance.scannedPax;
        await tx.attendance.delete({
          where: { id: attendance.id },
        });
        if (isWalkInGuest) {
          await tx.invitation.delete({
            where: { id: invitation.id },
          });
          await tx.guest.delete({
            where: { id: invitation.guest.id },
          });
        }
        undoRes = {
          result: 'UNDONE' as const,
          rolledBackPax,
          scannedPax: 0,
          remainingPax: maxPax,
          status: 'NOT_CHECKED_IN',
          walkInDeleted: isWalkInGuest,
        };
      }

      if (syncOp) {
        await tx.offlineSyncOp.create({
          data: {
            id: syncOp.id,
            eventId: syncOp.eventId,
            opType: syncOp.opType,
            status: 'APPLIED',
            deviceId: syncOp.deviceId,
            scannedById: syncOp.scannedById,
            clientTimestamp: syncOp.clientTimestamp,
            details: JSON.stringify(undoRes),
          },
        });
      }

      return undoRes;
    });

    // Notify Google Sheets webhook if connected (best-effort, non-blocking so the
    // gate is never delayed; resyncGoogleSheet recovers a missed row).
    void this.dispatchGoogleSheetSync(
      eventId,
      invitation.guest,
      -rollbackResult.rolledBackPax,
      rollbackResult.scannedPax,
      maxPax,
      rollbackResult.remainingPax,
      rollbackResult.status,
      userId,
      scannerSource,
    ).catch((err: unknown) => this.warnSheetSyncFailure(err));

    return {
      ...rollbackResult,
      guestName: invitation.guest.name,
      message:
        'Check-in untuk ' +
        invitation.guest.name +
        ' (' +
        rollbackResult.rolledBackPax +
        ' pax) berhasil diurungkan.',
    };
  }

  private async executeAtomicCheckIn(
    invitationId: string,
    eventId: string,
    userId: string | null,
    scannerSource: ScannerSource,
    pax: number,
    maxPax: number,
    syncOp?: SyncOpTransactionMeta,
  ) {
    const maxRetries = 3;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await this.attemptAtomicCheckIn(
          invitationId,
          eventId,
          userId,
          scannerSource,
          pax,
          maxPax,
          syncOp,
        );
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          syncOp
        ) {
          const existingOp = await this.db.offlineSyncOp.findUnique({
            where: { id: syncOp.id },
          });
          if (existingOp) {
            throw error;
          }
        }
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === 'P2002' || error.code === 'P2034') &&
          attempt < maxRetries - 1
        ) {
          // Concurrent first-scan or transient write conflict: retry in a fresh transaction
          continue;
        }
        throw error;
      }
    }
    throw new ConflictException('Concurrent check-in conflict, please retry');
  }

  private async attemptAtomicCheckIn(
    invitationId: string,
    eventId: string,
    userId: string | null,
    scannerSource: ScannerSource,
    pax: number,
    maxPax: number,
    syncOp?: SyncOpTransactionMeta,
  ) {
    return this.db.$transaction(async (tx) => {
      const existingAttendance = await tx.attendance.findUnique({
        where: { invitationId },
      });

      const now = new Date();

      if (!existingAttendance) {
        // First scan for this invitation
        const created = await tx.attendance.create({
          data: {
            invitationId,
            eventId,
            scannedById: userId,
            scannerSource,
            scannedPax: pax,
            scannedAt: now,
            status: 'VALID',
          },
        });

        await tx.attendanceCheckIn.create({
          data: {
            attendanceId: created.id,
            scannedById: userId,
            scannerSource,
            scannedPax: pax,
            scannedAt: now,
          },
        });

        const remainingPax = maxPax - pax;
        const status: AttendanceCheckInStatus =
          remainingPax === 0 ? 'COMPLETE' : 'PARTIAL';

        const firstScanRes = {
          result: 'CHECKED_IN' as const,
          status,
          scannedPax: pax,
          remainingPax,
          deltaPax: pax,
          attendance: {
            scannedPax: pax,
            scannedAt: now,
          },
        };

        if (syncOp) {
          await tx.offlineSyncOp.create({
            data: {
              id: syncOp.id,
              eventId: syncOp.eventId,
              opType: syncOp.opType,
              status: 'APPLIED',
              deviceId: syncOp.deviceId,
              scannedById: syncOp.scannedById,
              clientTimestamp: syncOp.clientTimestamp,
              details: JSON.stringify(firstScanRes),
            },
          });
        }

        return firstScanRes;
      }

      const incrRes = await this.applyIncrementalCheckIn(
        tx,
        existingAttendance,
        userId,
        scannerSource,
        pax,
        maxPax,
        now,
      );

      if (syncOp) {
        await tx.offlineSyncOp.create({
          data: {
            id: syncOp.id,
            eventId: syncOp.eventId,
            opType: syncOp.opType,
            status: 'APPLIED',
            deviceId: syncOp.deviceId,
            scannedById: syncOp.scannedById,
            clientTimestamp: syncOp.clientTimestamp,
            details: JSON.stringify(incrRes),
          },
        });
      }

      return incrRes;
    });
  }

  private async applyIncrementalCheckIn(
    tx: Prisma.TransactionClient,
    attendance: { id: string; scannedPax: number; scannedAt: Date },
    userId: string | null,
    scannerSource: ScannerSource,
    pax: number,
    maxPax: number,
    now: Date,
  ) {
    if (attendance.scannedPax >= maxPax) {
      return {
        result: 'ALREADY_CHECKED_IN' as const,
        status: 'COMPLETE' as const,
        scannedPax: attendance.scannedPax,
        remainingPax: 0,
        attendance: {
          scannedPax: attendance.scannedPax,
          scannedAt: attendance.scannedAt,
        },
      };
    }

    const remainingPax = maxPax - attendance.scannedPax;
    if (pax > remainingPax) {
      throw new BadRequestException('Jumlah pax melebihi sisa kuota');
    }

    // Atomic conditional update ensuring scannedPax <= maxPax - pax
    const updateResult = await tx.attendance.updateMany({
      where: {
        id: attendance.id,
        scannedPax: {
          lte: maxPax - pax,
        },
      },
      data: {
        scannedPax: {
          increment: pax,
        },
        scannedAt: now,
        scannedById: userId,
        scannerSource,
      },
    });

    if (updateResult.count === 0) {
      // Concurrency race: capacity was taken by another concurrent scan
      const current = await tx.attendance.findUnique({
        where: { id: attendance.id },
      });
      if (current && current.scannedPax >= maxPax) {
        return {
          result: 'ALREADY_CHECKED_IN' as const,
          status: 'COMPLETE' as const,
          scannedPax: current.scannedPax,
          remainingPax: 0,
          attendance: {
            scannedPax: current.scannedPax,
            scannedAt: current.scannedAt,
          },
        };
      }
      throw new ConflictException(
        'Kapasitas tamu telah terisi oleh proses scan lain',
      );
    }

    // Read the newly persisted post-update Attendance record inside the transaction
    const updated = await tx.attendance.findUnique({
      where: { id: attendance.id },
    });

    if (!updated) {
      throw new NotFoundException('Attendance record not found');
    }

    // Insert immutable audit log
    await tx.attendanceCheckIn.create({
      data: {
        attendanceId: attendance.id,
        scannedById: userId,
        scannerSource,
        scannedPax: pax,
        scannedAt: now,
      },
    });

    const newTotal = updated.scannedPax;
    const finalRemaining = Math.max(0, maxPax - newTotal);
    const status: AttendanceCheckInStatus =
      finalRemaining === 0 ? 'COMPLETE' : 'PARTIAL';

    return {
      result: 'CHECKED_IN' as const,
      status,
      scannedPax: newTotal,
      remainingPax: finalRemaining,
      deltaPax: pax,
      attendance: {
        scannedPax: newTotal,
        scannedAt: updated.scannedAt,
      },
    };
  }

  private async authorizeEventOperator(
    eventId: string,
    userId: string,
    role: Role,
  ) {
    if (role === Role.STAFF) {
      throw new ForbiddenException(
        'Staff tidak memiliki izin untuk mengelola integrasi Google Sheets',
      );
    }

    const user = await this.db.user.findUnique({
      where: { id: userId },
    });
    if (!user || !user.isActive) {
      throw new NotFoundException('Event not found');
    }

    if (user.role === Role.STAFF) {
      throw new ForbiddenException(
        'Staff tidak memiliki izin untuk mengelola integrasi Google Sheets',
      );
    }

    if (user.role === Role.SUPER_ADMIN) {
      const event = await this.db.event.findUnique({
        where: { id: eventId },
        select: { id: true, userId: true, title: true, content: true },
      });
      if (!event) throw new NotFoundException('Event not found');
      return event;
    }

    if (user.role === Role.ADMIN) {
      const event = await this.db.event.findUnique({
        where: { id: eventId },
        select: { id: true, userId: true, title: true, content: true },
      });
      if (!event || event.userId !== userId) {
        throw new NotFoundException('Event not found');
      }
      return event;
    }

    throw new ForbiddenException('Anda tidak memiliki akses ke acara ini');
  }

  private async buildLiveAttendanceCore(event: {
    id: string;
    title: string;
    slug: string;
    eventDate: Date;
    status: string;
  }) {
    const eventId = event.id;

    const [guests, recentAudits] = await Promise.all([
      this.db.guest.findMany({
        where: { eventId },
        select: {
          id: true,
          name: true,
          category: true,
          maxPax: true,
          customGreeting: true,
          tableNumber: true,
          invitation: {
            select: {
              uniqueCode: true,
              status: true,
              rsvpPax: true,
              attendances: {
                select: {
                  scannedPax: true,
                  scannedAt: true,
                  status: true,
                  scannerSource: true,
                  staff: { select: { email: true } },
                },
              },
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      this.db.attendanceCheckIn.findMany({
        where: { attendance: { eventId } },
        select: {
          id: true,
          scannedPax: true,
          scannedAt: true,
          scannerSource: true,
          staff: { select: { email: true } },
          attendance: {
            select: {
              invitation: {
                select: {
                  guest: {
                    select: {
                      id: true,
                      name: true,
                      category: true,
                      maxPax: true,
                      customGreeting: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: { scannedAt: 'desc' },
        take: 30,
      }),
    ]);

    let totalInvitedPax = 0;
    let checkedInGuestsCount = 0;
    let checkedInPax = 0;

    const categoryMap = new Map<
      string,
      {
        totalGuests: number;
        checkedInGuests: number;
        totalPax: number;
        checkedInPax: number;
      }
    >();

    const guestList = guests.map((g) => {
      const cat = g.category || 'REGULAR';
      totalInvitedPax += g.maxPax;

      if (!categoryMap.has(cat)) {
        categoryMap.set(cat, {
          totalGuests: 0,
          checkedInGuests: 0,
          totalPax: 0,
          checkedInPax: 0,
        });
      }
      const catStats = categoryMap.get(cat)!;
      catStats.totalGuests += 1;
      catStats.totalPax += g.maxPax;

      const att = g.invitation?.attendances?.[0];
      const isCheckedIn = Boolean(
        att && att.scannedPax > 0 && att.status === 'VALID',
      );

      if (isCheckedIn && att) {
        checkedInGuestsCount += 1;
        checkedInPax += att.scannedPax;
        catStats.checkedInGuests += 1;
        catStats.checkedInPax += att.scannedPax;
      }

      return {
        id: g.id,
        name: g.name,
        category: cat,
        customGreeting: g.customGreeting,
        maxPax: g.maxPax,
        tableNumber: g.tableNumber ?? null,
        code: g.invitation?.uniqueCode || null,
        isCheckedIn,
        scannedPax: att?.scannedPax || 0,
        remainingPax: Math.max(0, g.maxPax - (att?.scannedPax || 0)),
        scannedAt: att?.scannedAt ? att.scannedAt.toISOString() : null,
        scannedBy:
          att?.staff?.email ||
          ((att as { scannerSource?: string } | undefined)?.scannerSource ===
          'FAMILY'
            ? 'Keluarga'
            : null),
        scannerSource: att
          ? (att as { scannerSource?: string }).scannerSource || 'STAFF'
          : null,
        rsvpStatus: g.invitation?.status || 'PENDING',
        rsvpPax: g.invitation?.rsvpPax || null,
      };
    });

    const remainingPax = Math.max(0, totalInvitedPax - checkedInPax);
    const checkInRate =
      totalInvitedPax > 0
        ? Number(((checkedInPax / totalInvitedPax) * 100).toFixed(1))
        : 0;

    const recentCheckIns = recentAudits.map((a) => {
      const guest = a.attendance.invitation.guest;
      return {
        id: a.id,
        guestId: guest.id,
        guestName: guest.name,
        category: guest.category || 'REGULAR',
        customGreeting: guest.customGreeting,
        scannedPax: a.scannedPax,
        maxPax: guest.maxPax,
        scannedAt: a.scannedAt.toISOString(),
        scannerSource:
          (a as { scannerSource?: string }).scannerSource || 'STAFF',
        scannedBy:
          a.staff?.email ||
          ((a as { scannerSource?: string }).scannerSource === 'FAMILY'
            ? 'Keluarga'
            : null),
      };
    });

    const categories = Array.from(categoryMap.entries()).map(
      ([name, stats]) => ({
        category: name,
        ...stats,
        rate:
          stats.totalPax > 0
            ? Number(((stats.checkedInPax / stats.totalPax) * 100).toFixed(1))
            : 0,
      }),
    );

    return {
      event: {
        id: event.id,
        title: event.title,
        slug: event.slug,
        eventDate: event.eventDate,
        status: event.status,
      },
      summary: {
        totalGuests: guests.length,
        totalInvitedPax,
        checkedInGuests: checkedInGuestsCount,
        checkedInPax,
        remainingPax,
        checkInRate,
        recentCheckInsCount: recentCheckIns.length,
        lastRefreshedAt: new Date().toISOString(),
      },
      categories,
      recentCheckIns,
      guests: guestList,
    };
  }

  async getLiveAttendance(eventId: string, userId: string, role: Role) {
    const event = await this.authorizeEvent(eventId, userId);
    const core = await this.buildLiveAttendanceCore(event);

    const contentObj =
      event.content && typeof event.content === 'object'
        ? (event.content as {
            integrations?: {
              googleSheetWebhookUrl?: string | null;
              googleSheetUpdatedAt?: string | null;
            };
          })
        : {};
    const googleSheetWebhookUrl =
      contentObj.integrations?.googleSheetWebhookUrl || null;
    const googleSheetUpdatedAt =
      contentObj.integrations?.googleSheetUpdatedAt || null;

    return {
      ...core,
      googleSheet: {
        connected: Boolean(googleSheetWebhookUrl),
        webhookUrl: role === Role.STAFF ? null : googleSheetWebhookUrl,
        lastUpdatedAt: googleSheetUpdatedAt,
      },
    };
  }

  async getClientLiveAttendance(eventId: string, clientId: string) {
    const event = await this.db.event.findFirst({
      where: eventScope(eventId, clientId, CLIENT_ACTOR),
      select: {
        id: true,
        title: true,
        slug: true,
        eventDate: true,
        status: true,
      },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    const core = await this.buildLiveAttendanceCore(event);

    return {
      event: core.event,
      summary: core.summary,
      categories: core.categories,
      recentCheckIns: core.recentCheckIns.map((item) => {
        const rest = { ...item } as Record<string, unknown>;
        delete rest.scannedBy;
        return rest;
      }),
      guests: core.guests.map((item) => {
        const rest = { ...item } as Record<string, unknown>;
        delete rest.scannedBy;
        return rest;
      }),
    };
  }

  async getGoogleSheetConfig(eventId: string, userId: string, role: Role) {
    const event = await this.authorizeEventOperator(eventId, userId, role);

    const content =
      event.content && typeof event.content === 'object'
        ? (event.content as {
            integrations?: {
              googleSheetWebhookUrl?: string | null;
              googleSheetUpdatedAt?: string | null;
            };
          })
        : {};
    const integrations = content.integrations || {};

    return {
      connected: Boolean(integrations.googleSheetWebhookUrl),
      webhookUrl: integrations.googleSheetWebhookUrl || '',
      lastUpdatedAt: integrations.googleSheetUpdatedAt || null,
      sampleScriptTemplate: this.generateAppsScriptTemplate(event.title),
    };
  }

  async updateGoogleSheetConfig(
    eventId: string,
    userId: string,
    role: Role,
    webhookUrl?: string,
  ) {
    const event = await this.authorizeEventOperator(eventId, userId, role);

    const currentContent: Record<string, unknown> =
      event.content &&
      typeof event.content === 'object' &&
      !Array.isArray(event.content)
        ? { ...(event.content as Record<string, unknown>) }
        : {};
    const integrations: Record<string, unknown> =
      currentContent.integrations &&
      typeof currentContent.integrations === 'object' &&
      !Array.isArray(currentContent.integrations)
        ? { ...(currentContent.integrations as Record<string, unknown>) }
        : {};

    const cleanUrl =
      webhookUrl && webhookUrl.trim()
        ? validateGoogleSheetWebhookUrl(webhookUrl)
        : null;
    integrations.googleSheetWebhookUrl = cleanUrl || null;
    integrations.googleSheetUpdatedAt = new Date().toISOString();
    currentContent.integrations = integrations;

    await this.db.event.update({
      where: { id: eventId },
      data: { content: currentContent as Prisma.InputJsonObject },
    });

    return {
      success: true,
      connected: Boolean(cleanUrl),
      webhookUrl: cleanUrl || '',
      message: cleanUrl
        ? 'Webhook Google Sheets berhasil disambungkan!'
        : 'Integrasi Google Sheets berhasil dinonaktifkan.',
    };
  }

  async testGoogleSheetWebhook(eventId: string, userId: string, role: Role) {
    const event = await this.authorizeEventOperator(eventId, userId, role);

    const content =
      event.content && typeof event.content === 'object'
        ? (event.content as {
            integrations?: { googleSheetWebhookUrl?: string | null };
          })
        : {};
    const rawWebhookUrl = content.integrations?.googleSheetWebhookUrl;
    const webhookUrl = validateGoogleSheetWebhookUrl(rawWebhookUrl || '');

    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    try {
      const testPayload = {
        event: 'TEST_PING',
        eventId: event.id,
        eventTitle: event.title,
        guestId: 'test-guest-id',
        guestName: 'Bpk. Hendra Gunawan & Istri (TEST)',
        category: 'VIP',
        scannedPax: 2,
        totalScannedPax: 2,
        maxPax: 2,
        remainingPax: 0,
        status: 'COMPLETE',
        scannedAt: new Date().toISOString(),
        scannedBy: user?.email || 'admin@irvite.id',
        isTest: true,
      };

      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testPayload),
        redirect: 'follow',
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok && res.status >= 400) {
        if (res.status === 401) {
          throw new Error(
            'Google menolak akses (HTTP 401 Unauthorized). Pengaturan izin di Google Apps Script belum disetel ke "Anyone" (Siapa saja). Silakan buka Apps Script > Deploy > Manage deployments > Edit > Ubah "Who has access" menjadi "Anyone" > Deploy ulang.',
          );
        }
        if (res.status === 403) {
          throw new Error(
            'Google menolak akses (HTTP 403 Forbidden). Akun Google Workspace Anda membatasi akses publik. Pastikan opsi "Who has access" disetel ke "Anyone" (Siapa saja).',
          );
        }
        if (res.status === 404) {
          throw new Error(
            'URL Webhook tidak ditemukan di Google (HTTP 404 Not Found). Pastikan URL Web App benar dan berakhiran "/exec".',
          );
        }
        throw new Error(
          `Google endpoint mengembalikan kode HTTP ${res.status}`,
        );
      }

      return {
        success: true,
        message:
          'Koneksi ke Google Sheets berhasil diuji! Data uji coba telah terkirim.',
      };
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error ? err.message : 'Timeout / Network Error';
      throw new BadRequestException(
        `Gagal menghubungi endpoint Google Sheets: ${errMsg}`,
      );
    }
  }

  async resyncGoogleSheet(eventId: string, userId: string, role: Role) {
    const event = await this.authorizeEventOperator(eventId, userId, role);

    const content =
      event.content && typeof event.content === 'object'
        ? (event.content as {
            integrations?: { googleSheetWebhookUrl?: string | null };
          })
        : {};
    const rawWebhookUrl = content.integrations?.googleSheetWebhookUrl;
    const webhookUrl = validateGoogleSheetWebhookUrl(rawWebhookUrl || '');

    const attendances = await this.db.attendance.findMany({
      where: { eventId },
      include: {
        invitation: { include: { guest: true } },
        checkIns: { orderBy: { scannedAt: 'asc' } },
        staff: { select: { email: true } },
      },
    });

    if (attendances.length === 0) {
      return {
        success: true,
        syncedCount: 0,
        message:
          'Belum ada data kehadiran untuk disinkronkan ke Google Sheets.',
      };
    }

    const validAttendances = attendances.filter((att) =>
      Boolean(att.invitation?.guest),
    );
    let syncedCount = 0;
    const BATCH_SIZE = 5;

    for (let i = 0; i < validAttendances.length; i += BATCH_SIZE) {
      const batch = validAttendances.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(async (att) => {
          const guest = att.invitation.guest;
          const payload = {
            event: 'GUEST_CHECK_IN',
            eventId: event.id,
            eventTitle: event.title,
            guestId: guest.id,
            guestName: guest.name,
            category: guest.category || 'REGULAR',
            scannedPax: att.scannedPax,
            totalScannedPax: att.scannedPax,
            maxPax: guest.maxPax,
            remainingPax: Math.max(0, guest.maxPax - att.scannedPax),
            status: att.scannedPax >= guest.maxPax ? 'COMPLETE' : 'PARTIAL',
            scannedAt: att.scannedAt.toISOString(),
            scannedBy:
              att.staff?.email ||
              (att.scannerSource === 'FAMILY' ? 'Keluarga' : 'Staff Scanner'),
            isTest: false,
          };

          try {
            await fetch(webhookUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(6000),
            });
            return 1;
          } catch (err: unknown) {
            const errMsg = err instanceof Error ? err.message : String(err);
            this.logger.warn(
              `Failed to resync check-in for guest ${guest.name} to Google Sheet: ${errMsg}`,
            );
            return 0;
          }
        }),
      );
      syncedCount += batchResults.reduce<number>((sum, val) => sum + val, 0);
    }

    return {
      success: true,
      syncedCount,
      message: `Berhasil menyinkronkan ${syncedCount} data kehadiran tamu ke Google Sheets!`,
    };
  }

  private warnSheetSyncFailure(err: unknown) {
    const reason = err instanceof Error ? err.message : String(err);
    this.logger.warn(`Google Sheet sync failed: ${reason}`);
  }

  private async dispatchGoogleSheetSync(
    eventId: string,
    guest: { id: string; name: string; category: string; maxPax: number },
    deltaPax: number,
    newTotalPax: number,
    maxPax: number,
    remainingPax: number,
    status: AttendanceCheckInStatus,
    userId: string | null,
    scannerSource: ScannerSource = 'STAFF',
  ) {
    try {
      const event = await this.db.event.findUnique({
        where: { id: eventId },
        select: { id: true, title: true, content: true },
      });
      if (!event) return;

      const content =
        event.content && typeof event.content === 'object'
          ? (event.content as {
              integrations?: { googleSheetWebhookUrl?: string | null };
            })
          : {};
      const rawWebhookUrl = content.integrations?.googleSheetWebhookUrl;
      if (!rawWebhookUrl || typeof rawWebhookUrl !== 'string') {
        return;
      }
      const webhookUrl = validateGoogleSheetWebhookUrl(rawWebhookUrl);

      const staff = userId
        ? await this.db.user.findUnique({
            where: { id: userId },
            select: { email: true },
          })
        : null;

      const payload = {
        event: 'GUEST_CHECK_IN',
        eventId: event.id,
        eventTitle: event.title,
        guestId: guest.id,
        guestName: guest.name,
        category: guest.category || 'REGULAR',
        scannedPax: deltaPax,
        totalScannedPax: newTotalPax,
        maxPax,
        remainingPax,
        status,
        scannedAt: new Date().toISOString(),
        scannedBy:
          staff?.email ||
          (scannerSource === 'FAMILY' ? 'Keluarga' : 'Staff Scanner'),
        isTest: false,
      };

      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Failed to sync check-in to Google Sheet for event ${eventId}: ${errMsg}`,
      );
    }
  }

  async getOfflineSnapshot(
    eventId: string,
    userId: string,
    _role: Role,
  ): Promise<OfflineSnapshotResponse> {
    void _role;
    const event = await this.authorizeEvent(eventId, userId);
    return this.buildOfflineSnapshot(event);
  }

  async getOfflineSnapshotForClient(
    eventId: string,
    clientId: string,
  ): Promise<OfflineSnapshotResponse> {
    const event = await this.authorizeFamilyScanner(eventId, clientId);
    return this.buildOfflineSnapshot(event);
  }

  private async buildOfflineSnapshot(
    event: Event,
  ): Promise<OfflineSnapshotResponse> {
    const eventId = event.id;

    const guests = await this.db.guest.findMany({
      where: { eventId },
      include: {
        invitation: {
          include: {
            attendances: {
              include: {
                checkIns: {
                  orderBy: { scannedAt: 'desc' },
                },
              },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const snapshotItems: OfflineGuestSnapshotItem[] = guests.map((g) => {
      const inv = g.invitation;
      const att = inv?.attendances?.[0];
      const scannedPax = att?.scannedPax || 0;
      const maxPax = g.maxPax || 1;
      let status: 'CHECKED_IN' | 'PARTIAL' | 'NOT_CHECKED_IN' =
        'NOT_CHECKED_IN';
      if (scannedPax >= maxPax) {
        status = 'CHECKED_IN';
      } else if (scannedPax > 0) {
        status = 'PARTIAL';
      }

      const catUpper = (g.category || '').toUpperCase();
      const isVip = catUpper.includes('VIP');

      return {
        guestId: g.id,
        name: g.name,
        category: g.category,
        isVip,
        tableNumber: g.tableNumber,
        maxPax: g.maxPax,
        invitationId: inv?.id || null,
        uniqueCode: inv?.uniqueCode || null,
        status,
        scannedPax,
        lastScannedAt: att?.scannedAt ? att.scannedAt.toISOString() : null,
      };
    });

    const totalGuests = snapshotItems.length;
    const totalCheckedInGuests = snapshotItems.filter(
      (i) => i.status !== 'NOT_CHECKED_IN',
    ).length;
    const totalCheckedInPax = snapshotItems.reduce(
      (acc, i) => acc + i.scannedPax,
      0,
    );

    const generatedAt = new Date();
    const eventDate = new Date(event.eventDate);
    const expiresAt = new Date(eventDate.getTime() + 24 * 60 * 60 * 1000);

    return {
      eventId: event.id,
      eventTitle: event.title,
      eventDate: event.eventDate.toISOString(),
      generatedAt: generatedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      totalGuests,
      totalCheckedInGuests,
      totalCheckedInPax,
      guests: snapshotItems,
    };
  }

  private isPermanentSyncError(err: unknown): boolean {
    if (
      err instanceof BadRequestException ||
      err instanceof NotFoundException ||
      err instanceof ForbiddenException
    ) {
      return true;
    }
    if (err instanceof ConflictException) {
      // Transient concurrency conflicts should be retryable; business state conflicts are permanent
      return !/concurrent check-in conflict|kapasitas tamu telah terisi oleh proses scan lain/i.test(
        err.message,
      );
    }
    return false;
  }

  async syncAttendance(
    eventId: string,
    userId: string,
    role: Role,
    dto: SyncAttendanceBatchDto,
  ) {
    await this.authorizeEvent(eventId, userId);
    return this.syncAttendanceCore(eventId, userId, 'STAFF', dto, role);
  }

  async syncAttendanceForClient(
    eventId: string,
    clientId: string,
    dto: SyncAttendanceBatchDto,
  ) {
    await this.authorizeFamilyScanner(eventId, clientId);
    return this.syncAttendanceCore(eventId, null, 'FAMILY', dto);
  }

  private async syncAttendanceCore(
    eventId: string,
    userId: string | null,
    scannerSource: ScannerSource,
    dto: SyncAttendanceBatchDto,
    _role?: Role,
  ) {
    void _role;

    const results: Array<{
      opId: string;
      status: 'APPLIED' | 'DUPLICATE' | 'FAILED';
      retryable?: boolean;
      type: string;
      message?: string;
      data?: unknown;
    }> = [];

    for (const op of dto.operations || []) {
      // 1. Idempotency check via OfflineSyncOp
      const existingOp = await this.db.offlineSyncOp.findUnique({
        where: { id: op.opId },
      });

      if (existingOp) {
        results.push({
          opId: op.opId,
          status: 'DUPLICATE',
          type: op.type,
          message: 'Operation already processed previously (idempotent)',
        });
        continue;
      }

      // 2. Process operation and record OfflineSyncOp in the SAME transaction
      const syncOpMeta: SyncOpTransactionMeta = {
        id: op.opId,
        eventId,
        opType: op.type,
        deviceId: op.deviceId || null,
        scannedById: userId,
        clientTimestamp: new Date(op.clientTimestamp || Date.now()),
      };

      try {
        let opResultData: unknown = null;

        if (op.type === 'CHECK_IN') {
          if (!op.code) {
            throw new BadRequestException('Code is required for CHECK_IN');
          }
          opResultData = await this.checkInCore(
            eventId,
            userId,
            scannerSource,
            op.code,
            op.pax || 1,
            syncOpMeta,
          );
        } else if (op.type === 'WALK_IN') {
          if (!op.walkInData || !op.walkInData.name) {
            throw new BadRequestException('Walk-in data is required');
          }
          const rawWalkInCategory =
            typeof op.walkInData.category === 'string'
              ? op.walkInData.category.trim()
              : '';
          const validatedWalkInCategory = rawWalkInCategory
            ? parseOrThrowGuestCategory(rawWalkInCategory)
            : 'ON_THE_SPOT';
          opResultData = await this.walkInCheckInCore(
            eventId,
            userId,
            scannerSource,
            {
              name: op.walkInData.name,
              pax: op.walkInData.pax || 1,
              category: validatedWalkInCategory,
              tableNumber: op.walkInData.tableNumber,
            },
            syncOpMeta,
          );
        } else if (op.type === 'UNDO') {
          opResultData = await this.undoCheckInCore(
            eventId,
            userId,
            scannerSource,
            op.code,
            op.invitationId,
            op.guestId,
            syncOpMeta,
          );
        } else {
          throw new BadRequestException(
            `Unsupported operation type: ${String(op.type)}`,
          );
        }

        results.push({
          opId: op.opId,
          status: 'APPLIED',
          type: op.type,
          data: opResultData,
        });
      } catch (err: unknown) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          const concurrentOp = await this.db.offlineSyncOp.findUnique({
            where: { id: op.opId },
          });
          if (concurrentOp) {
            results.push({
              opId: op.opId,
              status: 'DUPLICATE',
              type: op.type,
              message: 'Operation already processed previously (idempotent)',
            });
            continue;
          }
        }
        const errorMsg =
          err instanceof Error && err.message
            ? err.message
            : 'Sync operation failed';
        const isPermanent = this.isPermanentSyncError(err);

        // Only record permanent validation/business failures in offlineSyncOp so transient DB/network errors can be retried with the same opId
        if (isPermanent) {
          try {
            await this.db.offlineSyncOp.create({
              data: {
                id: op.opId,
                eventId,
                opType: op.type,
                status: 'FAILED',
                deviceId: op.deviceId || null,
                scannedById: userId,
                clientTimestamp: new Date(op.clientTimestamp || Date.now()),
                details: errorMsg,
              },
            });
          } catch {
            // Ignore error logging op
          }
        }

        results.push({
          opId: op.opId,
          status: 'FAILED',
          retryable: !isPermanent,
          type: op.type,
          message: errorMsg,
        });
      }
    }

    return {
      eventId,
      totalOperations: dto.operations?.length || 0,
      appliedCount: results.filter((r) => r.status === 'APPLIED').length,
      duplicateCount: results.filter((r) => r.status === 'DUPLICATE').length,
      failedCount: results.filter((r) => r.status === 'FAILED').length,
      results,
    };
  }

  private generateAppsScriptTemplate(eventTitle: string): string {
    return `// ==============================================================
// IRVITE.ID - SCRIPT PENERIMA DATA CHECK-IN REALTIME GOOGLE SHEETS
// Event: ${eventTitle}
// ==============================================================
// CARA PEMASANGAN (HANYA 1 MENIT):
// 1. Buka Google Sheets Anda yang ingin dipakai memantau tamu.
// 2. Klik menu "Extensions" (Ekstensi) > "Apps Script".
// 3. Hapus kode yang ada, lalu COPY-PASTE SELURUH KODE DI BAWAH INI.
// 4. Klik tombol "Deploy" (Terapkan) di pojok kanan atas > "New deployment" (Penerapan baru).
// 5. Pilih jenis "Web app" (Aplikasi Web).
// 6. Pada kolom "Who has access" (Siapa yang memiliki akses), pilih "Anyone" (Siapa saja).
// 7. Klik "Deploy" dan SALIN URL Web App yang dihasilkan.
// 8. Tempelkan URL tersebut ke kolom Webhook URL di IRVITE.ID Admin.
// ==============================================================

function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    var data = JSON.parse(e.postData.contents);
    
    // Header otomatis jika spreadsheet masih kosong
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Waktu Check-in",
        "Nama Tamu",
        "Kategori",
        "Pax Masuk",
        "Total Hadir",
        "Kuota Pax",
        "Status",
        "Petugas Scan",
        "Keterangan"
      ]);
      sheet.getRange(1, 1, 1, 9)
        .setFontWeight("bold")
        .setBackground("#EFEBE9")
        .setFontColor("#3E2723");
      sheet.setFrozenRows(1);
    }
    
    var timeFormatted = Utilities.formatDate(
      new Date(data.scannedAt), 
      "GMT+7", 
      "yyyy-MM-dd HH:mm:ss"
    );
    
    var note = data.isTest ? "TEST PING" : "LIVE SCANNER";
    
    sheet.appendRow([
      timeFormatted,
      data.guestName,
      data.category || "REGULAR",
      data.scannedPax,
      data.totalScannedPax,
      data.maxPax,
      data.status,
      data.scannedBy,
      note
    ]);
    
    return ContentService.createTextOutput(JSON.stringify({ result: "success" }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ result: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;
  }
}
