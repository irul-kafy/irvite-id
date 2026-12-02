import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Header,
  Headers,
  HttpException,
  InternalServerErrorException,
  Logger,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle, seconds } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ClientPortalService } from './client-portal.service';
import {
  CreatePortalGuestDto,
  UpdatePortalGuestDto,
  SetPortalWaStatusDto,
} from './dto/client-portal.dto';
import { CreatePortalReviewDto } from '../showcase/dto/showcase-stories.dto';
import { MAX_PORTAL_REVIEW_PHOTO_BYTES } from '../showcase/showcase-stories.service';

@Controller(['api/v1/client-portal', 'client-portal'])
export class ClientPortalController {
  private readonly logger = new Logger(ClientPortalController.name);

  constructor(private readonly clientPortalService: ClientPortalService) {}

  @Public()
  @Throttle({ default: { limit: 120, ttl: seconds(60) } })
  @Get(':eventId')
  @Header('Cache-Control', 'no-store')
  async getPortalData(
    @Param('eventId') eventId: string,
    @Headers('x-client-portal-key') headerKey?: string,
  ) {
    try {
      return await this.clientPortalService.getPortalData(eventId, headerKey);
    } catch (err: unknown) {
      if (err instanceof HttpException) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      this.logger.error(
        `Failed to load client portal data for event ${eventId}: ${msg}`,
        stack,
      );
      throw new InternalServerErrorException(
        'Terjadi kesalahan internal saat memuat data portal klien.',
      );
    }
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Post(':eventId/guests')
  @Header('Cache-Control', 'no-store')
  async addGuest(
    @Param('eventId') eventId: string,
    @Headers('x-client-portal-key') headerKey: string | undefined,
    @Body() dto: CreatePortalGuestDto,
  ) {
    return this.clientPortalService.addGuest(eventId, headerKey, dto);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Patch(':eventId/guests/:guestId')
  @Header('Cache-Control', 'no-store')
  async updateGuest(
    @Param('eventId') eventId: string,
    @Param('guestId') guestId: string,
    @Headers('x-client-portal-key') headerKey: string | undefined,
    @Body() dto: UpdatePortalGuestDto,
  ) {
    return this.clientPortalService.updateGuest(
      eventId,
      guestId,
      headerKey,
      dto,
    );
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Delete(':eventId/guests/:guestId')
  @Header('Cache-Control', 'no-store')
  async deleteGuest(
    @Param('eventId') eventId: string,
    @Param('guestId') guestId: string,
    @Headers('x-client-portal-key') headerKey?: string,
  ) {
    return this.clientPortalService.deleteGuest(eventId, guestId, headerKey);
  }

  @Public()
  @Throttle({ default: { limit: 120, ttl: seconds(60) } })
  @Post(':eventId/guests/:guestId/wa-status')
  @Header('Cache-Control', 'no-store')
  async setGuestWaStatus(
    @Param('eventId') eventId: string,
    @Param('guestId') guestId: string,
    @Headers('x-client-portal-key') headerKey: string | undefined,
    @Body() dto: SetPortalWaStatusDto,
  ) {
    return this.clientPortalService.setGuestWaStatus(
      eventId,
      guestId,
      headerKey,
      dto.isSent,
    );
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: seconds(60) } })
  @Post(':eventId/invitations/sync')
  @Header('Cache-Control', 'no-store')
  async syncMissingInvitations(
    @Param('eventId') eventId: string,
    @Headers('x-client-portal-key') headerKey?: string,
  ) {
    return this.clientPortalService.syncMissingInvitations(eventId, headerKey);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: seconds(60) } })
  @Delete(':eventId/wishes/:wishId')
  @Header('Cache-Control', 'no-store')
  async deleteWish(
    @Param('eventId') eventId: string,
    @Param('wishId') wishId: string,
    @Headers('x-client-portal-key') headerKey?: string,
  ) {
    return this.clientPortalService.deleteWish(eventId, wishId, headerKey);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Get(':eventId/review')
  @Header('Cache-Control', 'no-store')
  async getPortalReview(
    @Param('eventId') eventId: string,
    @Headers('x-client-portal-key') headerKey?: string,
  ) {
    return this.clientPortalService.getPortalReviewState(eventId, headerKey);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: seconds(60) } })
  @Post(':eventId/review')
  @Header('Cache-Control', 'no-store')
  async submitPortalReview(
    @Param('eventId') eventId: string,
    @Headers('x-client-portal-key') headerKey: string | undefined,
    @Body() dto: CreatePortalReviewDto,
  ) {
    return this.clientPortalService.submitPortalReview(eventId, headerKey, dto);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: seconds(60) } })
  @Post(':eventId/review/photo')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        files: 1,
        fileSize: MAX_PORTAL_REVIEW_PHOTO_BYTES,
      },
    }),
  )
  async uploadPortalReviewPhoto(
    @Param('eventId') eventId: string,
    @Headers('x-client-portal-key') headerKey: string | undefined,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.clientPortalService.uploadPortalReviewPhoto(
      eventId,
      headerKey,
      file,
    );
  }
}
