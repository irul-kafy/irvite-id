import {
  Controller,
  Get,
  Header,
  Headers,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from 'database';
import { assertCronRequest } from '../common/cron-secret';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { ActivityLogsService } from './activity-logs.service';
import { ActivityLogQueryDto } from './dto/activity-log-query.dto';

@Controller(['api/v1/activity-logs', 'activity-logs'])
export class ActivityLogsController {
  constructor(private readonly activityLogsService: ActivityLogsService) {}

  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @Get()
  listLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ActivityLogQueryDto,
  ) {
    return this.activityLogsService.listLogs(query, user);
  }

  /**
   * Cron endpoint to purge activity logs older than retention period (180 days).
   * Protected with CRON_SECRET.
   * Vercel Cron calls it with GET (see vercel.json); POST stays for manual runs.
   */
  @Public()
  @Get('cron/cleanup')
  @Header('Cache-Control', 'no-store')
  scheduledCleanup(
    @Headers('authorization') authHeader?: string,
    @Headers('x-cron-secret') cronSecretHeader?: string,
  ) {
    return this.cleanupOldLogs(authHeader, cronSecretHeader);
  }

  @Public()
  @Post('cron/cleanup')
  async cleanupOldLogs(
    @Headers('authorization') authHeader?: string,
    @Headers('x-cron-secret') cronSecretHeader?: string,
  ) {
    assertCronRequest(process.env, {
      authorization: authHeader,
      'x-cron-secret': cronSecretHeader,
    });

    return this.activityLogsService.cleanupOldLogs(180);
  }
}

