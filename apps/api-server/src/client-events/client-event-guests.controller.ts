import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { seconds, Throttle } from '@nestjs/throttler';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import {
  ClientRoute,
  CurrentClient,
} from '../client-auth/client-session.guard';
import type { ClientSession } from '../client-auth/client-session.guard';
import { ClientPortalService } from '../client-portal/client-portal.service';
import {
  CreatePortalGuestDto,
  SetPortalWaStatusDto,
  UpdatePortalGuestDto,
} from '../client-portal/dto/client-portal.dto';
import { recordClientActivity } from './client-activity';

/** Guest and wish management for a signed-in client on their own invitations. */
@Controller(['api/v1/client/events', 'client/events'])
export class ClientEventGuestsController {
  constructor(
    private readonly clientPortal: ClientPortalService,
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
}
