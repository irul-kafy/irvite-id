import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { AppService } from './app.service';
import { Public } from './auth/decorators/public.decorator';

@Controller('health')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  getHealth(): string {
    return this.appService.getHealth();
  }

  @Public()
  @Get('db')
  async getDatabaseHealth(): Promise<{ status: string; message: string }> {
    const result = await this.appService.checkDatabaseHealth();
    if (result.status !== 'ok') {
      // Uptime monitors key off the status code, so a failed check must be 503.
      throw new ServiceUnavailableException(result);
    }
    return result;
  }

  @Public()
  @Get('version')
  getVersion(): { version: string; timestamp: string; deploymentId?: string } {
    const commitSha = process.env.VERCEL_GIT_COMMIT_SHA;
    const deploymentId = process.env.VERCEL_DEPLOYMENT_ID;
    return {
      version: commitSha || '1.0.2-portal-fix',
      timestamp: commitSha ? new Date().toISOString() : '2026-11-12T11:25:00Z',
      ...(deploymentId ? { deploymentId } : {}),
    };
  }
}
