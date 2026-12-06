import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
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

@Controller('client-auth')
@Public()
export class ClientAuthController {
  constructor(private readonly clientAuthService: ClientAuthService) {}

  @Post('register')
  register(@Body() dto: ClientRegisterDto) {
    return this.clientAuthService.register(dto);
  }

  @Post('login')
  login(@Body() dto: ClientLoginDto) {
    return this.clientAuthService.login(dto);
  }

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
