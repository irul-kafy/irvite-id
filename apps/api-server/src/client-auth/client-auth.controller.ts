import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle, seconds } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { ThrottleAccount } from '../common/client-throttler.guard';
import { ClientAuthService } from './client-auth.service';
import {
  ClientGoogleDto,
  ClientLoginDto,
  ClientRegisterDto,
  SaveClientDraftDto,
} from './dto/client-auth.dto';

function extractBearer(authHeader?: string): string | undefined {
  if (!authHeader) return undefined;
  const [scheme, token] = authHeader.split(' ');
  return scheme?.toLowerCase() === 'bearer' ? token : undefined;
}

@Controller(['api/v1/client-auth', 'client-auth'])
@Public()
export class ClientAuthController {
  constructor(private readonly clientAuthService: ClientAuthService) {}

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

  @Get('me')
  async me(@Headers('authorization') authHeader?: string) {
    const payload = await this.clientAuthService.verifyClientToken(
      extractBearer(authHeader),
    );
    return this.clientAuthService.getProfile(payload.sub);
  }

  @Get('orders')
  async listOrders(@Headers('authorization') authHeader?: string) {
    const payload = await this.clientAuthService.verifyClientToken(
      extractBearer(authHeader),
    );
    return this.clientAuthService.listOrders(payload.sub);
  }

  @Get('drafts')
  async listDrafts(@Headers('authorization') authHeader?: string) {
    const payload = await this.clientAuthService.verifyClientToken(
      extractBearer(authHeader),
    );
    return this.clientAuthService.listDrafts(payload.sub);
  }

  @Post('drafts')
  async saveDraft(
    @Headers('authorization') authHeader: string | undefined,
    @Body() dto: SaveClientDraftDto,
  ) {
    const payload = await this.clientAuthService.verifyClientToken(
      extractBearer(authHeader),
    );
    return this.clientAuthService.saveDraft(payload.sub, dto);
  }

  @Get('drafts/:id')
  async getDraft(
    @Headers('authorization') authHeader: string | undefined,
    @Param('id') id: string,
  ) {
    const payload = await this.clientAuthService.verifyClientToken(
      extractBearer(authHeader),
    );
    return this.clientAuthService.getDraft(payload.sub, id);
  }

  @Delete('drafts/:id')
  async deleteDraft(
    @Headers('authorization') authHeader: string | undefined,
    @Param('id') id: string,
  ) {
    const payload = await this.clientAuthService.verifyClientToken(
      extractBearer(authHeader),
    );
    return this.clientAuthService.deleteDraft(payload.sub, id);
  }
}
