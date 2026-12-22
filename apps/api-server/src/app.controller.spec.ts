import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './database/prisma.service';

describe('AppController', () => {
  let appController: AppController;
  let queryRaw: jest.Mock;

  beforeEach(async () => {
    queryRaw = jest.fn();
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: queryRaw,
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "API is running"', () => {
      expect(appController.getHealth()).toBe('API is running');
    });
  });

  describe('GET /health/db', () => {
    it('returns the ok body when the database answers', async () => {
      queryRaw.mockResolvedValue([{ 1: 1 }]);
      await expect(appController.getDatabaseHealth()).resolves.toEqual({
        status: 'ok',
        message: 'Database connection successful',
      });
    });

    it('throws a 503 with the same body shape when the database check fails', async () => {
      queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED'));
      const error = await appController.getDatabaseHealth().catch((e) => e);
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getStatus()).toBe(503);
      expect((error as ServiceUnavailableException).getResponse()).toEqual({
        status: 'error',
        message: 'Database connection failed',
      });
    });

    it('does not leak the driver error into the response', async () => {
      queryRaw.mockRejectedValue(new Error('secret-host.internal:3306'));
      const error = await appController.getDatabaseHealth().catch((e) => e);
      expect(JSON.stringify(error.getResponse())).not.toContain('secret-host');
    });
  });
});
