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
  UseGuards,
} from '@nestjs/common';
import { Role } from 'database';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  sendStoredAsset,
  type StoredAssetFile,
} from '../media/stored-asset-file';
import { TemplateStudioV2Guard } from '../templates/guards/template-studio-v2.guard';
import {
  CreateDesignDraftDto,
  PublishDesignDto,
  SaveDesignDraftDto,
} from './dto/event-design.dto';
import { EventDesignDraftsService } from './event-design-drafts.service';
import { EventDesignPublishService } from './event-design-publish.service';
import { EventDesignsService } from './event-designs.service';

export const EVENT_DESIGN_PATHS = [
  'api/v1/events/:eventId/design',
  'events/:eventId/design',
];

@Roles(Role.SUPER_ADMIN, Role.ADMIN)
@Controller(EVENT_DESIGN_PATHS)
export class EventDesignsController {
  constructor(
    private readonly designs: EventDesignsService,
    private readonly drafts: EventDesignDraftsService,
    private readonly publishing: EventDesignPublishService,
  ) {}

  @Get()
  getDesign(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.designs.getDesign(eventId, user);
  }

  @Get('versions')
  listVersions(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.designs.listVersions(eventId, user);
  }

  @Post('draft')
  @UseGuards(TemplateStudioV2Guard)
  createDraft(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateDesignDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.drafts.createDraft(eventId, dto, user);
  }

  @Patch('draft')
  @UseGuards(TemplateStudioV2Guard)
  saveDraft(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: SaveDesignDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.drafts.saveDraft(eventId, dto, user);
  }

  @Post('draft/publish')
  @UseGuards(TemplateStudioV2Guard)
  publish(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: PublishDesignDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.publishing.publish(eventId, dto, user);
  }

  @Get('assets/:assetId/file')
  @Header('X-Content-Type-Options', 'nosniff')
  async getAssetFile(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('range') rangeHeader: string | undefined,
    @Res() response: Response,
  ) {
    let asset: StoredAssetFile;
    try {
      asset = await this.designs.openAsset(eventId, assetId, user);
    } catch (error) {
      response.setHeader('Cache-Control', 'no-store');
      throw error;
    }
    return sendStoredAsset(response, asset, rangeHeader, 'private');
  }
}
