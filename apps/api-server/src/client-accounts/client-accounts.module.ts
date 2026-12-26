import { Module } from '@nestjs/common';
import { ClientAuthModule } from '../client-auth/client-auth.module';
import { DatabaseModule } from '../database/database.module';
import { ClientAccountsController } from './client-accounts.controller';
import { ClientAccountsService } from './client-accounts.service';

@Module({
  imports: [DatabaseModule, ClientAuthModule],
  controllers: [ClientAccountsController],
  providers: [ClientAccountsService],
})
export class ClientAccountsModule {}
