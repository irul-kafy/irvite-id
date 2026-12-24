/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { ConflictException } from '@nestjs/common';
import { Prisma } from 'database';
import { packageTemplateId } from './package-template-id';
import { TemplatesService } from './templates.service';

const manifest = JSON.stringify({
  schemaVersion: 1,
  name: 'Imported Garden',
  themeCode: 'IMPORTED_GARDEN',
  renderer: 'GENERIC',
  assets: { thumbnail: 'thumbnail.png' },
  config: {
    version: 1,
    theme: {
      primaryColor: '#173F5F',
      secondaryColor: '#C9A86A',
      backgroundColor: '#F5F0E8',
      textColor: '#20242A',
    },
    typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
    sections: [
      { id: 'eventDetails', enabled: true, order: 1, variant: 'default' },
    ],
  },
});

describe('TemplatesService package import', () => {
  it('stores validated assets and creates a hidden generic-renderer template', async () => {
    const tx = {
      template: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(({ data }) => ({ id: 'tpl-1', ...data })),
      },
      templateAsset: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      template: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn().mockImplementation((callback) => callback(tx)),
    };
    const storage = {
      generateKey: jest.fn().mockReturnValue('media/asset.png'),
      writeFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    const service = new TemplatesService(prisma as never, storage as never);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
    const result = await service.importPackage(
      manifest,
      JSON.stringify([{ fieldName: 'asset_0', slot: 'thumbnail', order: 0 }]),
      [
        { fieldname: 'asset_0', size: png.length, buffer: png },
      ] as Express.Multer.File[],
    );

    expect(storage.writeFile).toHaveBeenCalledWith('media/asset.png', png);
    expect(tx.template.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Imported Garden',
        themeCode: 'IMPORTED_GARDEN',
        renderer: 'GENERIC',
        status: 'HIDDEN',
      }),
    });
    expect(result).toMatchObject({
      id: packageTemplateId('IMPORTED_GARDEN'),
      status: 'HIDDEN',
      assetCount: 1,
    });
  });

  it('removes written files when the database transaction fails', async () => {
    const prisma = {
      template: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn().mockRejectedValue(new Error('DB failure')),
    };
    const storage = {
      generateKey: jest.fn().mockReturnValue('media/asset.png'),
      writeFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    const service = new TemplatesService(prisma as never, storage as never);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
    await expect(
      service.importPackage(
        manifest,
        JSON.stringify([{ fieldName: 'asset_0', slot: 'thumbnail', order: 0 }]),
        [
          { fieldname: 'asset_0', size: png.length, buffer: png },
        ] as Express.Multer.File[],
      ),
    ).rejects.toThrow('DB failure');
    expect(storage.deleteFile).toHaveBeenCalledWith('media/asset.png');
  });

  describe('simultaneous imports of one themeCode (no SERIALIZABLE on TiDB)', () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
    const run = (service: TemplatesService) =>
      service.importPackage(
        manifest,
        JSON.stringify([{ fieldName: 'asset_0', slot: 'thumbnail', order: 0 }]),
        [
          { fieldname: 'asset_0', size: png.length, buffer: png },
        ] as Express.Multer.File[],
      );
    const makeStorage = () => ({
      generateKey: jest.fn().mockReturnValue('media/asset.png'),
      writeFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    });

    it('derives one stable uuid per themeCode', () => {
      const id = packageTemplateId('IMPORTED_GARDEN');
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(packageTemplateId(' imported_garden ')).toBe(id);
      expect(packageTemplateId('OTHER')).not.toBe(id);
    });

    it('uses the stable id and the default isolation level', async () => {
      const create = jest.fn(({ data }: { data: { id: string } }) =>
        Promise.resolve(data),
      );
      const tx = {
        template: { findFirst: jest.fn().mockResolvedValue(null), create },
        templateAsset: { createMany: jest.fn() },
      };
      const $transaction = jest.fn((callback) => callback(tx));
      const service = new TemplatesService(
        { template: tx.template, $transaction } as never,
        makeStorage() as never,
      );
      await run(service);
      expect(create.mock.calls[0][0].data.id).toBe(
        packageTemplateId('IMPORTED_GARDEN'),
      );
      expect(
        ($transaction.mock.calls[0] as unknown[])[1] as undefined,
      ).toBeUndefined();
    });

    it('falls back to a random id when a renamed template still owns it', async () => {
      const stable = packageTemplateId('IMPORTED_GARDEN');
      const create = jest.fn(({ data }: { data: { id: string } }) =>
        Promise.resolve(data),
      );
      const tx = {
        template: {
          findFirst: jest.fn(({ where }: { where: { id?: string } }) =>
            Promise.resolve(where.id === stable ? { id: stable } : null),
          ),
          create,
        },
        templateAsset: { createMany: jest.fn() },
      };
      const service = new TemplatesService(
        {
          template: { findFirst: jest.fn().mockResolvedValue(null) },
          $transaction: jest.fn((callback) => callback(tx)),
        } as never,
        makeStorage() as never,
      );
      await run(service);
      expect(create.mock.calls[0][0].data.id).not.toBe(stable);
    });

    it('answers 409 to the loser', async () => {
      const service = new TemplatesService(
        {
          template: { findFirst: jest.fn().mockResolvedValue(null) },
          $transaction: jest.fn().mockRejectedValue(
            new Prisma.PrismaClientKnownRequestError('dup', {
              code: 'P2002',
              clientVersion: 'test',
              meta: { target: 'PRIMARY' },
            }),
          ),
        } as never,
        makeStorage() as never,
      );
      await expect(run(service)).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
