import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { seconds, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { AttendanceService } from '../attendance/attendance.service';
import { ResolveAttendanceDto } from '../attendance/dto/resolve-attendance.dto';
import { CheckInDto } from '../attendance/dto/check-in.dto';
import { WalkInCheckInDto } from '../attendance/dto/walk-in-check-in.dto';
import { UndoCheckInDto } from '../attendance/dto/undo-check-in.dto';
import { SyncAttendanceBatchDto } from '../attendance/dto/sync-attendance.dto';
import {
  ClientRoute,
  CurrentClient,
} from '../client-auth/client-session.guard';
import type { ClientSession } from '../client-auth/client-session.guard';
import { ClientPortalService } from '../client-portal/client-portal.service';
import {
  CreateGiftNoteDto,
  CreatePortalGuestDto,
  SetPortalWaStatusDto,
  SetWishVisibilityDto,
  UpdateGiftNoteDto,
  UpdateGuestMessageTemplateDto,
  UpdateMealOptionsDto,
  UpdatePortalGuestDto,
} from '../client-portal/dto/client-portal.dto';
import { CLIENT_ACTOR } from '../events/event-access';
import { ConfirmImportDto } from '../guests/dto/confirm-import.dto';
import { GuestsImportService } from '../guests/guests-import.service';
import { GuestsService } from '../guests/guests.service';
import { ExportQueryDto } from '../reports/dto/export-query.dto';
import { recordClientActivity } from './client-activity';

/** Guest and wish management for a signed-in client on their own invitations. */
@Controller(['api/v1/client/events', 'client/events'])
export class ClientEventGuestsController {
  constructor(
    private readonly clientPortal: ClientPortalService,
    private readonly guestsImport: GuestsImportService,
    private readonly guests: GuestsService,
    private readonly attendance: AttendanceService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  @ClientRoute()
  @Throttle({ default: { limit: 120, ttl: seconds(60) } })
  @Get(':eventId/guests')
  @Header('Cache-Control', 'no-store')
  listGuests(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.clientPortal.getPortalData(eventId, {
      kind: 'client',
      clientId: client.id,
    });
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Post(':eventId/guests')
  @Header('Cache-Control', 'no-store')
  async addGuest(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreatePortalGuestDto,
  ) {
    const created = await this.clientPortal.addGuest(
      eventId,
      { kind: 'client', clientId: client.id },
      dto,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GUEST_CREATED',
      { guestId: created.id },
    );
    return created;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Patch(':eventId/guests/:guestId')
  @Header('Cache-Control', 'no-store')
  async updateGuest(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
    @Body() dto: UpdatePortalGuestDto,
  ) {
    const updated = await this.clientPortal.updateGuest(
      eventId,
      guestId,
      { kind: 'client', clientId: client.id },
      dto,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GUEST_UPDATED',
      { guestId },
    );
    return updated;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Delete(':eventId/guests/:guestId/members/:memberId')
  @Header('Cache-Control', 'no-store')
  async deleteGroupMember(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    const result = await this.clientPortal.deleteGroupMember(
      eventId,
      guestId,
      memberId,
      { kind: 'client', clientId: client.id },
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GROUP_MEMBER_DELETED',
      { guestId, memberId },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Delete(':eventId/guests/:guestId')
  @Header('Cache-Control', 'no-store')
  async deleteGuest(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
  ) {
    const result = await this.clientPortal.deleteGuest(eventId, guestId, {
      kind: 'client',
      clientId: client.id,
    });
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GUEST_DELETED',
      { guestId },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 120, ttl: seconds(60) } })
  @Post(':eventId/guests/:guestId/wa-status')
  @Header('Cache-Control', 'no-store')
  async setGuestWaStatus(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('guestId', ParseUUIDPipe) guestId: string,
    @Body() dto: SetPortalWaStatusDto,
  ) {
    const result = await this.clientPortal.setGuestWaStatus(
      eventId,
      guestId,
      { kind: 'client', clientId: client.id },
      dto.isSent,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GUEST_WA_STATUS',
      { guestId, isSent: dto.isSent },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Patch(':eventId/meal-options')
  @Header('Cache-Control', 'no-store')
  async updateMealOptions(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: UpdateMealOptionsDto,
  ) {
    const result = await this.clientPortal.updateMealOptions(
      eventId,
      { kind: 'client', clientId: client.id },
      dto.mealOptions,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_MEAL_OPTIONS_UPDATED',
      { count: result.mealOptions.length },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Get(':eventId/gift-notes')
  @Header('Cache-Control', 'no-store')
  listGiftNotes(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.clientPortal.listGiftNotes(eventId, {
      kind: 'client',
      clientId: client.id,
    });
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Post(':eventId/gift-notes')
  @Header('Cache-Control', 'no-store')
  async createGiftNote(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateGiftNoteDto,
  ) {
    const created = await this.clientPortal.createGiftNote(
      eventId,
      { kind: 'client', clientId: client.id },
      dto,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GIFT_NOTE_CREATED',
      { giftNoteId: created.id, kind: created.kind },
    );
    return created;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Patch(':eventId/gift-notes/:giftNoteId')
  @Header('Cache-Control', 'no-store')
  async updateGiftNote(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('giftNoteId', ParseUUIDPipe) giftNoteId: string,
    @Body() dto: UpdateGiftNoteDto,
  ) {
    const updated = await this.clientPortal.updateGiftNote(
      eventId,
      giftNoteId,
      { kind: 'client', clientId: client.id },
      dto,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GIFT_NOTE_UPDATED',
      { giftNoteId },
    );
    return updated;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Delete(':eventId/gift-notes/:giftNoteId')
  @Header('Cache-Control', 'no-store')
  async deleteGiftNote(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('giftNoteId', ParseUUIDPipe) giftNoteId: string,
  ) {
    const result = await this.clientPortal.deleteGiftNote(eventId, giftNoteId, {
      kind: 'client',
      clientId: client.id,
    });
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GIFT_NOTE_DELETED',
      { giftNoteId },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Patch(':eventId/message-template')
  @Header('Cache-Control', 'no-store')
  async updateGuestMessageTemplate(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: UpdateGuestMessageTemplateDto,
  ) {
    const result = await this.clientPortal.updateGuestMessageTemplate(
      eventId,
      { kind: 'client', clientId: client.id },
      dto.template,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_WA_TEMPLATE_UPDATED',
      { customized: Boolean(result.guestMessageTemplate) },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Patch(':eventId/wishes/:wishId/visibility')
  @Header('Cache-Control', 'no-store')
  async setWishVisibility(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('wishId', ParseUUIDPipe) wishId: string,
    @Body() dto: SetWishVisibilityDto,
  ) {
    const result = await this.clientPortal.setWishVisibility(
      eventId,
      wishId,
      { kind: 'client', clientId: client.id },
      dto.hidden,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_WISH_VISIBILITY_UPDATED',
      { wishId, hidden: result.hidden },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 30, ttl: seconds(60) } })
  @Delete(':eventId/wishes/:wishId')
  @Header('Cache-Control', 'no-store')
  async deleteWish(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('wishId', ParseUUIDPipe) wishId: string,
  ) {
    const result = await this.clientPortal.deleteWish(eventId, wishId, {
      kind: 'client',
      clientId: client.id,
    });
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_WISH_DELETED',
      { wishId },
    );
    return result;
  }

  @ClientRoute()
  @Throttle({ default: { limit: 20, ttl: seconds(60) } })
  @Post(':eventId/guests/import/file/preview')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024, // 5 MB
      },
    }),
  )
  previewImportFile(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Berkas tidak ditemukan. Harap unggah berkas .xlsx atau .csv.',
      );
    }
    return this.guestsImport.previewFile(
      eventId,
      client.id,
      CLIENT_ACTOR,
      file.buffer,
      file.originalname,
    );
  }

  @ClientRoute()
  @Throttle({ default: { limit: 15, ttl: seconds(60) } })
  @Post(':eventId/guests/import/confirm')
  @Header('Cache-Control', 'no-store')
  async confirmImport(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: ConfirmImportDto,
  ) {
    const result = await this.guestsImport.confirmImport(
      eventId,
      client.id,
      CLIENT_ACTOR,
      dto,
    );
    await recordClientActivity(
      this.activityLogs,
      client,
      eventId,
      'CLIENT_GUESTS_IMPORTED',
      { importedCount: result.importedCount },
    );
    return result;
  }

  @ClientRoute()
  @Get(':eventId/guests/import/template')
  async getImportTemplate(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Res() res: Response,
  ) {
    await this.guestsImport.assertEventAccessible(
      eventId,
      client.id,
      CLIENT_ACTOR,
    );
    const buffer = await this.guestsImport.getTemplateBuffer();

    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="template_data_tamu.xlsx"',
      'Content-Length': buffer.length,
      'Cache-Control': 'no-store',
    });
    res.end(buffer);
  }

  @ClientRoute()
  @Get(':eventId/guests/export')
  async exportGuests(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query() query: ExportQueryDto,
    @Res() res: Response,
  ) {
    const result = await this.guests.exportGuests(
      eventId,
      client.id,
      CLIENT_ACTOR,
      query,
    );

    res.set({
      'Content-Type': result.contentType,
      'Content-Disposition': `attachment; filename="${result.filename}"`,
      'Content-Length': result.buffer.length,
      'Cache-Control': 'no-store',
    });
    res.end(result.buffer);
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Get(':eventId/attendance')
  @Header('Cache-Control', 'no-store')
  getAttendance(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.attendance.getClientLiveAttendance(eventId, client.id);
  }

  @ClientRoute()
  @Throttle({ default: { limit: 120, ttl: seconds(60) } })
  @Post(':eventId/attendance/resolve')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  resolveAttendance(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: ResolveAttendanceDto,
  ) {
    return this.attendance.resolveForClient(eventId, client.id, dto.code);
  }

  @ClientRoute()
  @Throttle({ default: { limit: 120, ttl: seconds(60) } })
  @Post(':eventId/attendance/check-in')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  checkInAttendance(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CheckInDto,
  ) {
    return this.attendance.checkInForClient(
      eventId,
      client.id,
      dto.code,
      dto.pax,
    );
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Post(':eventId/attendance/walk-in')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  walkInAttendance(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: WalkInCheckInDto,
  ) {
    return this.attendance.walkInCheckInForClient(eventId, client.id, dto);
  }

  @ClientRoute()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Post(':eventId/attendance/undo')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  undoAttendance(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: UndoCheckInDto,
  ) {
    return this.attendance.undoCheckInForClient(
      eventId,
      client.id,
      dto.code,
      dto.invitationId,
      dto.guestId,
    );
  }

  @ClientRoute()
  @Throttle({ default: { limit: 30, ttl: seconds(60) } })
  @Get(':eventId/attendance/offline-snapshot')
  @Header('Cache-Control', 'no-store')
  getOfflineSnapshot(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.attendance.getOfflineSnapshotForClient(eventId, client.id);
  }

  @ClientRoute()
  @Throttle({ default: { limit: 30, ttl: seconds(60) } })
  @Post(':eventId/attendance/sync')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  syncAttendance(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: SyncAttendanceBatchDto,
  ) {
    return this.attendance.syncAttendanceForClient(eventId, client.id, dto);
  }
}
