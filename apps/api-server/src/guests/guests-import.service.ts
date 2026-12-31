import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../database/prisma.service';
import { InvitationsService } from '../invitations/invitations.service';
import { Role, Prisma, InvitationStatus } from 'database';
import { parseSpreadsheetBuffer } from './utils/spreadsheet-parser';
import {
  detectDuplicates,
  ExistingGuestInfo,
} from './utils/duplicate-detector';
import { fetchGoogleSheetCsv } from './utils/google-sheets-fetcher';
import { generateGuestImportTemplate } from './utils/template-generator';
import { generateGuestImportReport } from './utils/report-generator';
import { normalizePhoneNumber } from './utils/phone-normalizer';
import {
  ALLOWED_GUEST_CATEGORIES,
  normalizeGuestCategory,
} from './utils/guest-category';
import { ConfirmImportDto } from './dto/confirm-import.dto';
import { ImportReportDto } from './dto/import-report.dto';
import {
  ActorRole,
  CLIENT_ACTOR,
  eventScope,
  isReadOnly,
  resolveEventGuestLimit,
} from '../events/event-access';
import {
  countQuotaGuestsLocked,
  GUEST_WRITE_TX_OPTIONS,
  lockEventRow,
} from './utils/guest-quota-lock';

const IMPORT_CHUNK_SIZE = 200;

/** A validated row waiting to be inserted. `result` is mutated in place once the insert outcome is known. */
interface PendingImportRow {
  cleanName: string;
  cleanCategory: string;
  cleanPhone: string | null;
  cleanEmail: string | null;
  cleanMaxPax: number;
  tableNumber: string | null;
  result: ImportResultItem;
}

export interface PreviewResult {
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  summary: PreviewSummary;
  rows: PreviewRowItem[];
}

export interface PreviewSummary {
  total: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  unusedColumns: string[];
}

export interface PreviewRowItem {
  sourceRow: number;
  name: string;
  category: string;
  phoneNumber: string | null;
  email: string | null;
  maxPax: number;
  status: string;
  isDuplicate: boolean;
  reasons: string[];
  duplicateReasons: string[];
}

export interface ImportResultItem {
  sourceRow: number;
  name: string;
  category: string;
  phoneNumber: string | null;
  email: string | null;
  maxPax: number;
  status: 'IMPORTED' | 'SKIPPED_DUPLICATE' | 'INVALID' | 'FAILED';
  reason?: string;
  guestId?: string;
  uniqueCode?: string;
}

@Injectable()
export class GuestsImportService {
  private readonly logger = new Logger(GuestsImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly invitationsService: InvitationsService,
  ) {}

  async assertEventAccessible(
    eventId: string,
    currentUserId: string,
    role: ActorRole,
    options?: { writable?: boolean },
  ) {
    if (role === Role.STAFF) {
      throw new ForbiddenException(
        'Staff tidak memiliki izin untuk mengimpor data tamu.',
      );
    }

    const event = await this.prisma.event.findFirst({
      where: eventScope(eventId, currentUserId, role),
      select: {
        id: true,
        status: true,
        description: true,
        clientAccountId: true,
        eventDate: true,
        activeUntil: true,
      },
    });

    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (options?.writable && event.status === 'ARCHIVED') {
      throw new ConflictException(
        'Acara telah diarsipkan dan tidak dapat menerima perubahan data.',
      );
    }
    if (options?.writable && role === CLIENT_ACTOR && isReadOnly(event)) {
      throw new ConflictException(
        'Masa aktif undangan acara telah berakhir dan tidak dapat diubah.',
      );
    }
    return event;
  }

  private async getExistingGuests(
    eventId: string,
  ): Promise<(ExistingGuestInfo & { category: string; isWalkIn: boolean })[]> {
    return this.prisma.guest.findMany({
      where: { eventId },
      select: {
        id: true,
        name: true,
        phoneNumber: true,
        email: true,
        category: true,
        isWalkIn: true,
      },
    });
  }

  async previewFile(
    eventId: string,
    currentUserId: string,
    role: ActorRole,
    fileBuffer: Buffer,
    fileName: string,
  ): Promise<PreviewResult> {
    await this.assertEventAccessible(eventId, currentUserId, role, {
      writable: true,
    });

    const lowerName = fileName.toLowerCase();
    let fileType: 'xlsx' | 'csv' = 'xlsx';
    if (lowerName.endsWith('.csv')) {
      fileType = 'csv';
    } else if (lowerName.endsWith('.xlsx')) {
      fileType = 'xlsx';
    } else {
      throw new BadRequestException(
        'Format berkas tidak didukung. Harap gunakan berkas .xlsx atau .csv.',
      );
    }

    const parsed = await parseSpreadsheetBuffer(fileBuffer, fileType);
    const existingGuests = await this.getExistingGuests(eventId);

    const dupMap = detectDuplicates(parsed.rows, existingGuests);

    const rows: PreviewRowItem[] = [];
    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;

    for (const r of parsed.rows) {
      const dupInfo = dupMap.get(r.sourceRow);
      const isDuplicate = dupInfo?.isDuplicate ?? false;
      const dupReasons = dupInfo?.duplicateReasons ?? [];

      let status = 'VALID';
      const reasons: string[] = [];

      if (!r.isValid) {
        status = r.errors[0];
        reasons.push(...r.errors);
        invalidCount++;
      } else if (isDuplicate) {
        status = 'POSSIBLE_DUPLICATE';
        reasons.push(...dupReasons);
        duplicateCount++;
      } else {
        validCount++;
      }

      rows.push({
        sourceRow: r.sourceRow,
        name: r.name,
        category: r.category,
        phoneNumber: r.phoneNumber,
        email: r.email,
        maxPax: r.maxPax,
        status,
        isDuplicate,
        reasons,
        duplicateReasons: dupReasons,
      });
    }

    return {
      totalRows: rows.length,
      validRows: validCount,
      duplicateRows: duplicateCount,
      invalidRows: invalidCount,
      summary: {
        total: rows.length,
        validCount,
        duplicateCount,
        invalidCount,
        unusedColumns: parsed.unusedColumns,
      },
      rows,
    };
  }

  async previewSheets(
    eventId: string,
    currentUserId: string,
    role: ActorRole,
    sheetUrl: string,
  ): Promise<PreviewResult> {
    await this.assertEventAccessible(eventId, currentUserId, role, {
      writable: true,
    });

    const csvBuffer = await fetchGoogleSheetCsv(sheetUrl);
    const parsed = await parseSpreadsheetBuffer(csvBuffer, 'csv');
    const existingGuests = await this.getExistingGuests(eventId);

    const dupMap = detectDuplicates(parsed.rows, existingGuests);

    const rows: PreviewRowItem[] = [];
    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;

    for (const r of parsed.rows) {
      const dupInfo = dupMap.get(r.sourceRow);
      const isDuplicate = dupInfo?.isDuplicate ?? false;
      const dupReasons = dupInfo?.duplicateReasons ?? [];

      let status = 'VALID';
      const reasons: string[] = [];

      if (!r.isValid) {
        status = r.errors[0];
        reasons.push(...r.errors);
        invalidCount++;
      } else if (isDuplicate) {
        status = 'POSSIBLE_DUPLICATE';
        reasons.push(...dupReasons);
        duplicateCount++;
      } else {
        validCount++;
      }

      rows.push({
        sourceRow: r.sourceRow,
        name: r.name,
        category: r.category,
        phoneNumber: r.phoneNumber,
        email: r.email,
        maxPax: r.maxPax,
        status,
        isDuplicate,
        reasons,
        duplicateReasons: dupReasons,
      });
    }

    return {
      totalRows: rows.length,
      validRows: validCount,
      duplicateRows: duplicateCount,
      invalidRows: invalidCount,
      summary: {
        total: rows.length,
        validCount,
        duplicateCount,
        invalidCount,
        unusedColumns: parsed.unusedColumns,
      },
      rows,
    };
  }

  async confirmImport(
    eventId: string,
    currentUserId: string,
    role: ActorRole,
    dto: ConfirmImportDto,
  ): Promise<{
    totalProcessed: number;
    importedCount: number;
    skippedDuplicateCount: number;
    invalidCount: number;
    failedCount: number;
    results: ImportResultItem[];
  }> {
    const event = await this.assertEventAccessible(
      eventId,
      currentUserId,
      role,
      { writable: true },
    );

    if (!dto.rows || dto.rows.length === 0) {
      throw new BadRequestException(
        'Tidak ada data baris tamu yang dikirim untuk diimpor.',
      );
    }

    if (dto.rows.length > 1000) {
      throw new BadRequestException(
        'Jumlah data melebihi batas maksimal 1.000 baris per impor.',
      );
    }

    // Re-query database to ensure fresh duplicate check at moment of confirm
    const existingGuests = await this.getExistingGuests(eventId);
    const eventOrder = await this.prisma.order.findUnique({
      where: { eventId },
      select: { packageCode: true, options: true, status: true },
    });
    const maxGuests = resolveEventGuestLimit(event, eventOrder);
    // Same rule as the manual add: walk-ins and crew do not use the quota.
    const existingQuotaCount = existingGuests.filter(
      (g) => !g.isWalkIn && g.category !== 'CREW_VENDOR',
    ).length;
    let pendingQuotaCount = 0;
    const normalizedRowsForDup = dto.rows.map((r) => {
      const pNorm = r.phoneNumber ? normalizePhoneNumber(r.phoneNumber) : null;
      return {
        sourceRow: r.sourceRow,
        name: (r.name || '').trim().replace(/\s+/g, ' '),
        phoneNumber: pNorm && pNorm.valid ? pNorm.phoneNumber : r.phoneNumber,
        email: r.email ? r.email.trim().toLowerCase() : null,
      };
    });
    const dupMap = detectDuplicates(normalizedRowsForDup, existingGuests);
    const activePhoneSet = new Set<string>();
    for (const eg of existingGuests) {
      if (eg.phoneNumber) {
        const pNorm = normalizePhoneNumber(eg.phoneNumber);
        activePhoneSet.add(
          pNorm.valid && pNorm.phoneNumber
            ? pNorm.phoneNumber
            : eg.phoneNumber.trim(),
        );
      }
    }

    const results: ImportResultItem[] = [];
    const pending: PendingImportRow[] = [];
    let skippedDuplicateCount = 0;
    let invalidCount = 0;

    for (const row of dto.rows) {
      // 1. Re-validate name
      const cleanName = (row.name || '').trim().replace(/\s+/g, ' ');
      if (!cleanName || cleanName.length === 0 || cleanName.length > 100) {
        invalidCount++;
        results.push({
          sourceRow: row.sourceRow,
          name: row.name,
          category: row.category || 'REGULAR',
          phoneNumber: row.phoneNumber || null,
          email: row.email || null,
          maxPax: row.maxPax || 1,
          status: 'INVALID',
          reason: 'Nama tamu tidak valid (harus 1-100 karakter).',
        });
        continue;
      }

      // 2. Re-validate category against canonical enum/list
      const rawCategory = (row.category || '').trim();
      const catNorm = normalizeGuestCategory(rawCategory);
      if (!catNorm.valid) {
        invalidCount++;
        results.push({
          sourceRow: row.sourceRow,
          name: cleanName,
          category: rawCategory,
          phoneNumber: row.phoneNumber || null,
          email: row.email || null,
          maxPax: row.maxPax || 1,
          status: 'INVALID',
          reason: `Kategori tamu tidak valid (INVALID_CATEGORY). Pilihan yang diizinkan: ${ALLOWED_GUEST_CATEGORIES.join(', ')}.`,
        });
        continue;
      }
      const cleanCategory = catNorm.category;

      // 3. Re-validate phone
      let cleanPhone: string | null = null;
      if (row.phoneNumber) {
        const phoneNorm = normalizePhoneNumber(row.phoneNumber);
        if (!phoneNorm.valid) {
          invalidCount++;
          results.push({
            sourceRow: row.sourceRow,
            name: cleanName,
            category: cleanCategory,
            phoneNumber: row.phoneNumber,
            email: row.email || null,
            maxPax: row.maxPax || 1,
            status: 'INVALID',
            reason: 'Format nomor telepon/WhatsApp tidak valid.',
          });
          continue;
        }
        cleanPhone = phoneNorm.phoneNumber;
      }

      // 4. Re-validate email
      let cleanEmail: string | null = null;
      if (row.email) {
        const emailLower = row.email.trim().toLowerCase();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (emailLower.length > 150 || !emailRegex.test(emailLower)) {
          invalidCount++;
          results.push({
            sourceRow: row.sourceRow,
            name: cleanName,
            category: cleanCategory,
            phoneNumber: cleanPhone,
            email: row.email,
            maxPax: row.maxPax || 1,
            status: 'INVALID',
            reason: 'Format email tidak valid.',
          });
          continue;
        }
        cleanEmail = emailLower;
      }

      // 5. Re-validate maxPax
      const rawPax = row.maxPax !== undefined ? Number(row.maxPax) : 1;
      if (
        !Number.isInteger(rawPax) ||
        rawPax < 1 ||
        rawPax > 50 ||
        isNaN(rawPax)
      ) {
        invalidCount++;
        results.push({
          sourceRow: row.sourceRow,
          name: cleanName,
          category: cleanCategory,
          phoneNumber: cleanPhone,
          email: cleanEmail,
          maxPax: rawPax,
          status: 'INVALID',
          reason: 'Jumlah pax harus berupa bilangan bulat antara 1 sampai 50.',
        });
        continue;
      }
      const cleanMaxPax = rawPax;

      // 6. Check duplicate handling (phone duplicates are strictly rejected even if importAnyway is true)
      const dupInfo = dupMap.get(row.sourceRow);
      const isPhoneCollision =
        Boolean(cleanPhone && activePhoneSet.has(cleanPhone)) ||
        Boolean(dupInfo?.hasPhoneDuplicate);

      if (isPhoneCollision || (dupInfo?.isDuplicate && !row.importAnyway)) {
        skippedDuplicateCount++;
        results.push({
          sourceRow: row.sourceRow,
          name: cleanName,
          category: cleanCategory,
          phoneNumber: cleanPhone,
          email: cleanEmail,
          maxPax: cleanMaxPax,
          status: 'SKIPPED_DUPLICATE',
          reason:
            dupInfo?.duplicateReasons.join('; ') ||
            'Nomor telepon/WhatsApp sudah terdaftar untuk tamu lain pada acara ini.',
        });
        continue;
      }

      // 7. Check package maxGuests entitlement before inserting. This is a
      // fast pre-check on the snapshot; the authoritative check runs under the
      // order row lock inside each insert transaction.
      if (cleanCategory !== 'CREW_VENDOR') {
        if (
          maxGuests !== null &&
          existingQuotaCount + pendingQuotaCount >= maxGuests
        ) {
          throw new BadRequestException(
            existingQuotaCount >= maxGuests
              ? `Batas kapasitas tamu undangan untuk paket acara ini (${maxGuests} tamu) telah tercapai. Silakan upgrade kapasitas paket terlebih dahulu.`
              : `Impor melebihi batas kapasitas tamu paket acara ini (${maxGuests} tamu). Silakan upgrade kapasitas paket atau kurangi jumlah baris impor.`,
          );
        }
        pendingQuotaCount++;
      }

      // 8. Queue the row. The result item keeps its place in source order and
      // is finalised (IMPORTED or FAILED) once its chunk has been written.
      const rawTableNumber = (row as { tableNumber?: string | null })
        .tableNumber;
      const result: ImportResultItem = {
        sourceRow: row.sourceRow,
        name: cleanName,
        category: cleanCategory,
        phoneNumber: cleanPhone,
        email: cleanEmail,
        maxPax: cleanMaxPax,
        status: 'IMPORTED',
      };
      results.push(result);
      pending.push({
        cleanName,
        cleanCategory,
        cleanPhone,
        cleanEmail,
        cleanMaxPax,
        tableNumber:
          typeof rawTableNumber === 'string' && rawTableNumber.trim()
            ? rawTableNumber.trim()
            : null,
        result,
      });
      if (cleanPhone) {
        activePhoneSet.add(cleanPhone);
      }
    }

    // 9. Insert queued rows in chunks, one transaction per chunk.
    for (let i = 0; i < pending.length; i += IMPORT_CHUNK_SIZE) {
      await this.insertChunk(
        eventId,
        pending.slice(i, i + IMPORT_CHUNK_SIZE),
        maxGuests,
      );
    }

    const importedCount = pending.filter(
      (p) => p.result.status === 'IMPORTED',
    ).length;
    const failedCount = pending.length - importedCount;

    return {
      totalProcessed: dto.rows.length,
      importedCount,
      skippedDuplicateCount,
      invalidCount,
      failedCount,
      results,
    };
  }

  /**
   * Re-counts the guests that use the quota under the event row lock and
   * rejects when adding `rows` would pass the package cap. No-op when the
   * event has no cap.
   */
  private async assertImportCapacityUnderLock(
    tx: Prisma.TransactionClient,
    eventId: string,
    maxGuests: number | null,
    rows: PendingImportRow[],
  ): Promise<void> {
    if (maxGuests === null) {
      return;
    }
    // Crew-only chunks take the lock too: inserting next to a writer that holds
    // locks on the event's guests can deadlock.
    await lockEventRow(tx, eventId);
    const adding = rows.filter((r) => r.cleanCategory !== 'CREW_VENDOR').length;
    if (adding === 0) {
      return;
    }
    const current = await countQuotaGuestsLocked(tx, eventId);
    if (current + adding > maxGuests) {
      throw new BadRequestException(
        `Impor melebihi batas kapasitas tamu paket acara ini (${maxGuests} tamu). Silakan upgrade kapasitas paket atau kurangi jumlah baris impor.`,
      );
    }
  }

  /**
   * Writes one chunk with guest.createMany then invitation.createMany inside a
   * single transaction. If that fails for any reason other than the quota, the
   * chunk is retried row by row so one bad row does not lose the others and
   * each failing row keeps its own error message.
   */
  private async insertChunk(
    eventId: string,
    chunk: PendingImportRow[],
    maxGuests: number | null,
  ): Promise<void> {
    const guestIds = chunk.map(() => randomUUID());
    const uniqueCodes = chunk.map(() =>
      this.invitationsService.generateSecureCode(),
    );
    // Distinct, increasing createdAt keeps the upload order stable for lists
    // that sort by creation time.
    const baseTime = Date.now();

    try {
      await this.prisma.$transaction(async (tx) => {
        await this.assertImportCapacityUnderLock(tx, eventId, maxGuests, chunk);
        await tx.guest.createMany({
          data: chunk.map((p, idx) => ({
            id: guestIds[idx],
            eventId,
            name: p.cleanName,
            category: p.cleanCategory,
            phoneNumber: p.cleanPhone,
            email: p.cleanEmail,
            maxPax: p.cleanMaxPax,
            tableNumber: p.tableNumber,
            createdAt: new Date(baseTime + idx),
          })),
        });
        await tx.invitation.createMany({
          data: chunk.map((p, idx) => ({
            eventId,
            guestId: guestIds[idx],
            uniqueCode: uniqueCodes[idx],
            status: InvitationStatus.PENDING,
          })),
        });
      }, GUEST_WRITE_TX_OPTIONS);

      chunk.forEach((p, idx) => {
        p.result.guestId = guestIds[idx];
        p.result.uniqueCode = uniqueCodes[idx];
      });
      return;
    } catch (err: unknown) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      this.logger.warn(
        `Chunk import of ${chunk.length} rows failed, retrying row by row: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    for (const p of chunk) {
      try {
        const txResult = await this.prisma.$transaction(async (tx) => {
          await this.assertImportCapacityUnderLock(tx, eventId, maxGuests, [p]);
          const guest = await tx.guest.create({
            data: {
              eventId,
              name: p.cleanName,
              category: p.cleanCategory,
              phoneNumber: p.cleanPhone,
              email: p.cleanEmail,
              maxPax: p.cleanMaxPax,
              tableNumber: p.tableNumber,
            },
            select: { id: true },
          });

          const invitation =
            await this.invitationsService.createInvitationWithRetry(tx, {
              eventId,
              guestId: guest.id,
              status: InvitationStatus.PENDING,
            });

          return { guestId: guest.id, uniqueCode: invitation.uniqueCode };
        }, GUEST_WRITE_TX_OPTIONS);

        p.result.guestId = txResult.guestId;
        p.result.uniqueCode = txResult.uniqueCode;
      } catch (err: unknown) {
        if (err instanceof BadRequestException) {
          throw err;
        }
        const error = err as Error;
        p.result.status = 'FAILED';
        p.result.reason = error.message || 'Gagal menyimpan ke database.';
        delete p.result.guestId;
        delete p.result.uniqueCode;
      }
    }
  }

  async getTemplateBuffer(): Promise<Buffer> {
    return generateGuestImportTemplate();
  }

  async getReportBuffer(dto: ImportReportDto): Promise<Buffer> {
    return generateGuestImportReport(dto.rows);
  }
}
