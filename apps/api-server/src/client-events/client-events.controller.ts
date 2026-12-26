import { Controller, Get, Header } from '@nestjs/common';
import {
  ClientRoute,
  CurrentClient,
} from '../client-auth/client-session.guard';
import type { ClientSession } from '../client-auth/client-session.guard';
import { ClientEventsService } from './client-events.service';

/** What a signed-in client sees of their own invitations. */
@Controller(['api/v1/client/events', 'client/events'])
export class ClientEventsController {
  constructor(private readonly clientEvents: ClientEventsService) {}

  @ClientRoute()
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentClient() client: ClientSession) {
    return this.clientEvents.list(client.id);
  }
}
