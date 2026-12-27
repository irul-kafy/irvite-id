import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { seconds, Throttle } from '@nestjs/throttler';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import {
  ClientRoute,
  CurrentClient,
} from '../client-auth/client-session.guard';
import type { ClientSession } from '../client-auth/client-session.guard';
import { EventsService } from '../events/events.service';
import { recordClientActivity } from './client-activity';
import { ClientEventActivationService } from './client-event-activation.service';
import { ClientEventEditorService } from './client-event-editor.service';
import { ClientEventPortalService } from './client-event-portal.service';
import { ClientEventsService } from './client-events.service';
import { ActivateClientEventDto } from './dto/activate-client-event.dto';
import { CreateClientEventDto } from './dto/create-client-event.dto';
import {
  ChangeSlugDto,
  ChangeTemplateDto,
  SaveContentGroupDto,
} from './dto/edit-client-event.dto';

/** What a signed-in client sees and does with their own invitations. */
@Controller(['api/v1/client/events', 'client/events'])
export class ClientEventsController {
  constructor(
    private readonly clientEvents: ClientEventsService,
    private readonly events: EventsService,
    private readonly portal: ClientEventPortalService,
    private readonly editor: ClientEventEditorService,
    private readonly activation: ClientEventActivationService,
    private readonly activityLogs: ActivityLogsService,
  ) {}

  @ClientRoute()
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentClient() client: ClientSession) {
    return this.clientEvents.list(client.id);
  }

  @ClientRoute()
  @Throttle({ default: { limit: 15, ttl: seconds(60) } })
  @Post()
  @Header('Cache-Control', 'no-store')
  async create(
    @CurrentClient() client: ClientSession,
    @Body() dto: CreateClientEventDto,
  ) {
    const created = await this.events.createClientInvitation(dto, client.id);
    await recordClientActivity(
      this.activityLogs,
      client,
      created.id,
      'CLIENT_EVENT_CREATED',
      {
        startMode: dto.startMode ?? 'catalog',
        ...(dto.themeCode ? { themeCode: dto.themeCode } : {}),
        ...(dto.templateId ? { templateId: dto.templateId } : {}),
      },
    );
    return created;
  }

  @ClientRoute()
  @Get(':eventId')
  @Header('Cache-Control', 'no-store')
  findOne(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.portal.get(client.id, eventId);
  }

  @ClientRoute()
  @Get(':eventId/preview')
  @Header('Cache-Control', 'no-store')
  preview(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query('templateId', new ParseUUIDPipe({ optional: true }))
    templateId?: string,
  ) {
    return this.events.resolveOwnerPreview(eventId, client.id, templateId);
  }

  @ClientRoute()
  @Patch(':eventId/content/:group')
  @HttpCode(HttpStatus.NO_CONTENT)
  saveContent(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('group') group: string,
    @Body() dto: SaveContentGroupDto,
  ) {
    return this.editor.saveContent(client, eventId, group, dto);
  }

  @ClientRoute()
  @Patch(':eventId/slug')
  changeSlug(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: ChangeSlugDto,
  ) {
    return this.editor.changeSlug(client, eventId, dto.slug);
  }

  @ClientRoute()
  @Get(':eventId/template-change')
  @Header('Cache-Control', 'no-store')
  previewTemplateChange(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query() query: ChangeTemplateDto,
  ) {
    return this.editor.previewTemplateChange(client, eventId, {
      themeCode: query.themeCode,
      templateId: query.templateId,
    });
  }

  @ClientRoute()
  @Put(':eventId/template')
  @HttpCode(HttpStatus.NO_CONTENT)
  changeTemplate(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: ChangeTemplateDto,
  ) {
    return this.editor.changeTemplate(client, eventId, {
      themeCode: dto.themeCode,
      templateId: dto.templateId,
    });
  }

  @ClientRoute()
  @Post(':eventId/activation')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  activate(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: ActivateClientEventDto,
  ) {
    return this.activation.activate(client, eventId, dto);
  }
}
