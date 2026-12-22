import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  constructor(private readonly prisma: PrismaService) {}
  getHealth(): string {
    return 'API is running';
  }

  async checkDatabaseHealth(): Promise<{ status: string; message: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', message: 'Database connection successful' };
    } catch (err: unknown) {
      this.logger.warn(
        `Database health check failed: ${err instanceof Error ? err.name : 'unknown error'}`,
      );
      return { status: 'error', message: 'Database connection failed' };
    }
  }
}
