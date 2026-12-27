import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { ClientAuthModule } from '../client-auth/client-auth.module';
import { ClientPortalModule } from '../client-portal/client-portal.module';
import { DatabaseModule } from '../database/database.module';
import { EventDesignsModule } from '../event-designs/event-designs.module';
import { EventsModule } from '../events/events.module';
import { GuestsModule } from '../guests/guests.module';
import { MediaModule } from '../media/media.module';
import { ClientEventActivationService } from './client-event-activation.service';
import { ClientEventDesignController } from './client-event-design.controller';
import { ClientEventEditorService } from './client-event-editor.service';
import { ClientEventGuestsController } from './client-event-guests.controller';
import { ClientEventMediaController } from './client-event-media.controller';
import { ClientEventPortalService } from './client-event-portal.service';
import { ClientEventsController } from './client-events.controller';
import { ClientEventsService } from './client-events.service';

@Module({
  imports: [
    AttendanceModule,
    DatabaseModule,
    ClientAuthModule,
    ClientPortalModule,
    EventDesignsModule,
    EventsModule,
    GuestsModule,
    MediaModule,
  ],
  controllers: [
    ClientEventsController,
    ClientEventDesignController,
    ClientEventMediaController,
    ClientEventGuestsController,
  ],
  providers: [
    ClientEventsService,
    ClientEventPortalService,
    ClientEventEditorService,
    ClientEventActivationService,
  ],
})
export class ClientEventsModule {}
