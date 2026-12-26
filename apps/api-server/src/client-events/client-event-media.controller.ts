import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  ClientRoute,
  CurrentClient,
} from '../client-auth/client-session.guard';
import type { ClientSession } from '../client-auth/client-session.guard';
import { CLIENT_ACTOR } from '../events/event-access';
import { ownerMediaSrc } from '../events/owned-event';
import { CreateMediaDto } from '../media/dto/create-media.dto';
import {
  MediaUploadTicketDto,
  RegisterMediaUploadDto,
} from '../media/dto/media-upload.dto';
import { TRANSPORT_FILE_SIZE_LIMIT } from '../media/media.constants';
import { MediaService } from '../media/media.service';
import { sendStoredAsset } from '../media/stored-asset-file';
import { OrderMediaDto } from './dto/edit-client-event.dto';

/** The photos and music of a client's own invitation. */
@Controller([
  'api/v1/client/events/:eventId/media',
  'client/events/:eventId/media',
])
export class ClientEventMediaController {
  constructor(private readonly media: MediaService) {}

  @ClientRoute()
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: TRANSPORT_FILE_SIZE_LIMIT },
    }),
  )
  async create(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateMediaDto,
  ) {
    if (!file) throw new BadRequestException('Pilih berkasnya dulu.');
    return this.withSrc(
      eventId,
      await this.media.create(eventId, dto, file, client.id, CLIENT_ACTOR),
    );
  }

  @ClientRoute()
  @Post('upload-ticket')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  createUploadTicket(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: MediaUploadTicketDto,
  ) {
    return this.media.createUploadTicket(eventId, dto, client.id, CLIENT_ACTOR);
  }

  @ClientRoute()
  @Post('register')
  async registerUpload(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: RegisterMediaUploadDto,
  ) {
    return this.withSrc(
      eventId,
      await this.media.registerUpload(
        eventId,
        dto.ticket,
        client.id,
        CLIENT_ACTOR,
      ),
    );
  }

  @ClientRoute()
  @Patch('order')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: OrderMediaDto,
  ) {
    return this.media.reorder(eventId, dto.mediaIds, client.id);
  }

  @ClientRoute()
  @Delete(':mediaId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ) {
    return this.media.remove(eventId, mediaId, client.id, CLIENT_ACTOR);
  }

  @ClientRoute()
  @Get(':mediaId/file')
  @Header('X-Content-Type-Options', 'nosniff')
  async file(
    @CurrentClient() client: ClientSession,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Headers('range') range: string | undefined,
    @Res() response: Response,
  ) {
    const file = await this.media.openFile(
      eventId,
      mediaId,
      client.id,
      CLIENT_ACTOR,
    );
    return sendStoredAsset(response, file, range, 'private');
  }

  private withSrc<T extends { id: string }>(eventId: string, media: T) {
    return { ...media, src: ownerMediaSrc(eventId, media.id) };
  }
}
