import { Module } from '@nestjs/common';
import { ClientAuthModule } from '../client-auth/client-auth.module';
import { DatabaseModule } from '../database/database.module';
import { EventsModule } from '../events/events.module';
import { MediaModule } from '../media/media.module';
import { ClientEventActivationService } from './client-event-activation.service';
import { ClientEventEditorService } from './client-event-editor.service';
import { ClientEventMediaController } from './client-event-media.controller';
import { ClientEventPortalService } from './client-event-portal.service';
import { ClientEventsController } from './client-events.controller';
import { ClientEventsService } from './client-events.service';

@Module({
  imports: [DatabaseModule, ClientAuthModule, EventsModule, MediaModule],
  controllers: [ClientEventsController, ClientEventMediaController],
  providers: [
    ClientEventsService,
    ClientEventPortalService,
    ClientEventEditorService,
    ClientEventActivationService,
  ],
})
export class ClientEventsModule {}
