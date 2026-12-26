import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Role } from 'database';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { ClientPasswordsService } from '../client-auth/client-passwords.service';
import { ClientAccountsService } from './client-accounts.service';
import {
  ClientAccountQueryDto,
  LinkClientAccountDto,
  UpdateClientAccountDto,
} from './dto/client-accounts.dto';

@Controller(['api/v1/client-accounts', 'client-accounts'])
@Roles(Role.SUPER_ADMIN)
export class ClientAccountsController {
  constructor(
    private readonly clientAccounts: ClientAccountsService,
    private readonly passwords: ClientPasswordsService,
  ) {}

  @Get()
  findAll(@Query() query: ClientAccountQueryDto) {
    return this.clientAccounts.findAll(query);
  }

  // The owner is wrapped, because an empty answer is not valid JSON.
  @Put('events/:eventId')
  async linkEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: LinkClientAccountDto,
  ) {
    return {
      clientAccount: await this.clientAccounts.linkEvent(
        eventId,
        dto.clientAccountId,
        user,
      ),
    };
  }

  @Get('stale-drafts')
  async staleDrafts() {
    return { data: await this.clientAccounts.staleDrafts() };
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.clientAccounts.findOne(id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientAccountDto,
  ) {
    return this.clientAccounts.setActive(id, dto.isActive, user);
  }

  @Post(':id/password-reset')
  @Header('Cache-Control', 'no-store')
  createPasswordReset(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.passwords.createReset(id, user);
  }
}
