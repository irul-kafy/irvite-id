/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
import { TemplatesService } from './templates.service';

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
const OLD_KEY = 'media/lama.png';

/** One studio template with one image and one invitation that has no copy yet. */
function makeHarness() {
  const steps: string[] = [];
  const designKeys: string[] = [];
  let assets = [
    { id: 'asset-1', slot: 'image', order: 0, storageKey: OLD_KEY },
  ];
  const db: any = {
    $queryRaw: jest.fn((strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FROM templates')) steps.push('lock');
      if (sql.includes('FROM events')) {
        return Promise.resolve([{ id: 'event-1', template_version_id: null }]);
      }
      if (sql.includes('FROM template_assets')) {
        return Promise.resolve(
          assets.map((a) => ({
            slot: a.slot,
            order: a.order,
            storage_key: a.storageKey,
            mime_type: 'image/png',
          })),
        );
      }
      return Promise.resolve([]);
    }),
    template: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'tpl-1',
        name: 'Senja',
        themeCode: 'SENJA_DANAU',
        renderer: 'GENERIC',
        status: 'ARCHIVED',
        config: null,
        assets: [{ storageKey: OLD_KEY }],
        _count: { events: 0 },
      }),
      update: jest.fn().mockResolvedValue({ id: 'tpl-1', assets: [] }),
      delete: jest.fn().mockResolvedValue({}),
    },
    templateVersion: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn(),
    },
    templateAsset: {
      findFirst: jest.fn(() => Promise.resolve(assets[0])),
      findUnique: jest.fn(() => Promise.resolve(assets[0] ?? null)),
      findMany: jest.fn(() => Promise.resolve(assets)),
      delete: jest.fn(() => {
        steps.push('delete row');
        assets = [];
        return Promise.resolve({});
      }),
      deleteMany: jest.fn(() => {
        assets = [];
        return Promise.resolve({});
      }),
      create: jest.fn(() => Promise.resolve({})),
    },
    event: { count: jest.fn().mockResolvedValue(0) },
    eventDesignVersion: {
      create: jest.fn(() => {
        steps.push('copy');
        return Promise.resolve({});
      }),
    },
    eventDesignAsset: {
      createMany: jest.fn(({ data }: any) => {
        designKeys.push(...data.map((row: any) => row.storageKey));
        return Promise.resolve({});
      }),
      findMany: jest.fn(() =>
        Promise.resolve(designKeys.map((storageKey) => ({ storageKey }))),
      ),
    },
  };
  db.$transaction = jest.fn((run: (tx: unknown) => unknown) =>
    Promise.resolve(run(db)),
  );
  const storage: any = {
    generateKey: jest.fn().mockReturnValue('media/baru.png'),
    writeFile: jest.fn().mockResolvedValue(undefined),
    deleteFile: jest.fn().mockResolvedValue(undefined),
  };
  return {
    db,
    steps,
    designKeys,
    storage,
    service: new TemplatesService(db, storage),
  };
}

describe('template files that invitations use', () => {
  it('deleteAsset copies the design first and keeps the shared file', async () => {
    const { service, steps, designKeys, storage, db } = makeHarness();
    await service.deleteAsset('tpl-1', 'asset-1');
    expect(steps).toEqual(['lock', 'copy', 'delete row']);
    expect(designKeys).toEqual([OLD_KEY]);
    expect(storage.deleteFile).not.toHaveBeenCalled();
    expect(db.$transaction.mock.calls[0][1]).toMatchObject({ timeout: 30000 });
  });

  it('replaceAssets copies the old file into the invitation before swapping it', async () => {
    const { service, steps, designKeys, storage, db } = makeHarness();
    await service.replaceAssets(
      'tpl-1',
      JSON.stringify([{ fieldName: 'asset_0', slot: 'image', order: 0 }]),
      [
        { fieldname: 'asset_0', size: PNG.length, buffer: PNG },
      ] as Express.Multer.File[],
    );
    expect(steps).toEqual(['lock', 'copy', 'delete row']);
    expect(designKeys).toEqual([OLD_KEY]);
    expect(db.templateAsset.create).toHaveBeenCalled();
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it('permanentDelete keeps a file that an invitation still uses', async () => {
    const used = makeHarness();
    used.designKeys.push(OLD_KEY);
    await used.service.permanentDelete('tpl-1');
    expect(used.storage.deleteFile).not.toHaveBeenCalled();

    const unused = makeHarness();
    await unused.service.permanentDelete('tpl-1');
    expect(unused.storage.deleteFile).toHaveBeenCalledWith(OLD_KEY);
  });
});
