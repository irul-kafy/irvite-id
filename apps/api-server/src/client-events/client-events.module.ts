import { Module } from '@nestjs/common';
import { ClientAuthModule } from '../client-auth/client-auth.module';
import { DatabaseModule } from '../database/database.module';
import { ClientEventsController } from './client-events.controller';
import { ClientEventsService } from './client-events.service';

@Module({
  imports: [DatabaseModule, ClientAuthModule],
  controllers: [ClientEventsController],
  providers: [ClientEventsService],
})
export class ClientEventsModule {}
