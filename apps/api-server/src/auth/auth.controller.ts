import { Throttle, seconds } from '@nestjs/throttler';
import {
  Controller,
  Post,
  Patch,
  Body,
  HttpCode,
  HttpStatus,
  Get,
} from '@nestjs/common';
import { Role } from 'database';
import { ThrottleAccount } from '../common/client-throttler.guard';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { UpdateSuperAdminAccountDto } from './dto/update-superadmin-account.dto';
import { Public } from './decorators/public.decorator';
import { Roles } from './decorators/roles.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import type { AuthenticatedUser } from './types/authenticated-user.type';

@Controller(['api/v1/auth', 'auth'])
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: seconds(60) } })
  @ThrottleAccount('email')
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Roles(Role.SUPER_ADMIN)
  @Throttle({ default: { limit: 5, ttl: seconds(60) } })
  @Patch('account')
  updateSuperAdminAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateSuperAdminAccountDto,
  ) {
    return this.authService.updateSuperAdminAccount(user, dto);
  }
}
