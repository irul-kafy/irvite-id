import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  ClientRoute,
  CurrentClient,
  type ClientSession,
} from '../client-auth/client-session.guard';
import type { DesignActor } from '../event-designs/design-access';
import {
  CreateDesignDraftDto,
  DesignUploadTicketsDto,
  PublishDesignDto,
  SaveDesignDraftDto,
} from '../event-designs/dto/event-design.dto';
import { EventDesignDraftsService } from '../event-designs/event-design-drafts.service';
import { EventDesignPublishService } from '../event-designs/event-design-publish.service';
import { EventDesignUploadsService } from '../event-designs/event-design-uploads.service';
import { EventDesignsService } from '../event-designs/event-designs.service';
import {
  sendStoredAsset,
  type StoredAssetFile,
} from '../media/stored-asset-file';
import {
  isJsonMediaType,
  UploadSizeGuard,
} from '../templates/guards/upload-size.guard';
import { ASSET_UPLOAD_LIMITS } from '../templates/templates.controller';

export const CLIENT_EVENT_DESIGN_PATHS = [
  'api/v1/client/events/:eventId/design',
  'client/events/:eventId/design',
];

function asClientActor(client: ClientSession): DesignActor {
  return { kind: 'client', id: client.id, name: client.name };
}

/** Client-owned design studio endpoints; every handler enforces @ClientRoute() + eventScope. */
@Controller(CLIENT_EVENT_DESIGN_PATHS)
export class ClientEventDesignController {
  constructor(
    private readonly designs: EventDesignsService,
    private readonly drafts: EventDesignDraftsService,
    private readonly publishing: EventDesignPublishService,
    private readonly uploads: EventDesignUploadsService,
  ) {}

  @ClientRoute()
  @Get()
  @Header('Cache-Control', 'no-store')
  getDesign(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentClient() client: ClientSession,
  ) {
    return this.designs.getDesign(eventId, asClientActor(client));
  }

  @ClientRoute()
  @Get('definition')
  @Header('Cache-Control', 'no-store')
  getDefinition(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentClient() client: ClientSession,
  ) {
    return this.designs.getDefinition(eventId, asClientActor(client));
  }

  @ClientRoute()
  @Get('versions')
  @Header('Cache-Control', 'no-store')
  listVersions(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentClient() client: ClientSession,
  ) {
    return this.designs.listVersions(eventId, asClientActor(client));
  }

  @ClientRoute()
  @Post('draft')
  createDraft(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateDesignDraftDto,
    @CurrentClient() client: ClientSession,
  ) {
    return this.drafts.createDraft(eventId, dto, asClientActor(client));
  }

  @ClientRoute()
  @Patch('draft')
  saveDraft(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: SaveDesignDraftDto,
    @CurrentClient() client: ClientSession,
  ) {
    return this.drafts.saveDraft(eventId, dto, asClientActor(client));
  }

  @ClientRoute()
  @Post('draft/publish')
  publish(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: PublishDesignDto,
    @CurrentClient() client: ClientSession,
  ) {
    return this.publishing.publish(eventId, dto, asClientActor(client));
  }

  @ClientRoute()
  @Post('uploads/tickets')
  issueTickets(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: DesignUploadTicketsDto,
    @CurrentClient() client: ClientSession,
  ) {
    return this.uploads.issueTickets(eventId, dto, asClientActor(client));
  }

  /** JSON registers files sent to Blob; multipart carries direct files. */
  @ClientRoute()
  @Post('assets')
  @UseGuards(UploadSizeGuard)
  @UseInterceptors(AnyFilesInterceptor({ limits: { ...ASSET_UPLOAD_LIMITS } }))
  uploadAssets(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body('assets') assets: string,
    @CurrentClient() client: ClientSession,
    @UploadedFiles() files: Express.Multer.File[] = [],
    @Headers('content-type') contentType?: string,
  ) {
    const actor = asClientActor(client);
    return isJsonMediaType(contentType)
      ? this.uploads.registerStaged(eventId, assets, actor)
      : this.uploads.registerFiles(eventId, assets, files, actor);
  }

  @SkipThrottle()
  @ClientRoute()
  @Get('assets/:assetId/file')
  @Header('X-Content-Type-Options', 'nosniff')
  async getAssetFile(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @CurrentClient() client: ClientSession,
    @Headers('range') rangeHeader: string | undefined,
    @Res() response: Response,
  ) {
    let asset: StoredAssetFile;
    try {
      asset = await this.designs.openAsset(
        eventId,
        assetId,
        asClientActor(client),
      );
    } catch (error) {
      response.setHeader('Cache-Control', 'no-store');
      throw error;
    }
    return sendStoredAsset(response, asset, rangeHeader, 'private');
  }
}
