import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle, seconds } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ThrottleAccount } from '../common/client-throttler.guard';
import { ClientAuthService } from './client-auth.service';
import { ClientPasswordsService } from './client-passwords.service';
import { ClientRoute, CurrentClient } from './client-session.guard';
import type { ClientSession } from './client-session.guard';
import {
  ClientGoogleDto,
  ClientLoginDto,
  ClientRegisterDto,
  SaveClientDraftDto,
} from './dto/client-auth.dto';
import {
  ChangeClientPasswordDto,
  ResetClientPasswordDto,
} from './dto/client-password.dto';

@Controller(['api/v1/client-auth', 'client-auth'])
@Public()
export class ClientAuthController {
  constructor(
    private readonly clientAuthService: ClientAuthService,
    private readonly passwords: ClientPasswordsService,
  ) {}

  @Throttle({ default: { limit: 30, ttl: seconds(60) } })
  @Post('register')
  register(@Body() dto: ClientRegisterDto) {
    return this.clientAuthService.register(dto);
  }

  @Throttle({ default: { limit: 10, ttl: seconds(60) } })
  @ThrottleAccount('phone')
  @Post('login')
  login(@Body() dto: ClientLoginDto) {
    return this.clientAuthService.login(dto);
  }

  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Post('google')
  loginWithGoogle(@Body() dto: ClientGoogleDto) {
    return this.clientAuthService.loginWithGoogle(dto);
  }

  @Throttle({ default: { limit: 60, ttl: seconds(60) } })
  @Post('password-reset')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetClientPasswordDto) {
    return this.passwords.reset(dto.token, dto.newPassword);
  }

  @Throttle({ default: { limit: 10, ttl: seconds(60) } })
  @ClientRoute()
  @Post('password')
  @HttpCode(HttpStatus.OK)
  changePassword(
    @CurrentClient() client: ClientSession,
    @Body() dto: ChangeClientPasswordDto,
  ) {
    return this.passwords.change(
      client.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  @ClientRoute()
  @Get('me')
  me(@CurrentClient() client: ClientSession) {
    return this.clientAuthService.getProfile(client.id);
  }

  @ClientRoute()
  @Get('orders')
  listOrders(@CurrentClient() client: ClientSession) {
    return this.clientAuthService.listOrders(client.id);
  }

  @ClientRoute()
  @Get('drafts')
  listDrafts(@CurrentClient() client: ClientSession) {
    return this.clientAuthService.listDrafts(client.id);
  }

  @ClientRoute()
  @Post('drafts')
  saveDraft(
    @CurrentClient() client: ClientSession,
    @Body() dto: SaveClientDraftDto,
  ) {
    return this.clientAuthService.saveDraft(client.id, dto);
  }

  @ClientRoute()
  @Get('drafts/:id')
  getDraft(@CurrentClient() client: ClientSession, @Param('id') id: string) {
    return this.clientAuthService.getDraft(client.id, id);
  }

  @ClientRoute()
  @Delete('drafts/:id')
  deleteDraft(@CurrentClient() client: ClientSession, @Param('id') id: string) {
    return this.clientAuthService.deleteDraft(client.id, id);
  }
}
