/* eslint-disable @typescript-eslint/no-unsafe-return */
import { removeUnusedAssets, versionsToPrune } from './design-cleanup';
import { ago, EVENT, makeDesignDb, uuid } from './design-db.fake-spec';
import { lockDesignVersions, type DesignRow } from './design-rows';

const row = (versionNo: number, extra: Partial<DesignRow> = {}): DesignRow => ({
  id: `v${versionNo}`,
  versionNo,
  status: 'ARCHIVED',
  assets: [],
  originVersionId: null,
  sourceTemplateId: null,
  sourceTemplateVersionId: null,
  updatedAt: ago(5),
  publishedAt: ago(5),
  ...extra,
});
const draft = (versionNo: number, extra: Partial<DesignRow> = {}) =>
  row(versionNo, { status: 'DRAFT', publishedAt: null, ...extra });

describe('history of an event design', () => {
  it('keeps the five newest versions that were live', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((n) => row(n));
    rows.push(row(7, { status: 'PUBLISHED' }), draft(8));
    expect(versionsToPrune(rows).sort()).toEqual(['v1', 'v2']);
    expect(versionsToPrune(rows.slice(0, 5))).toEqual([]);
  });

  it('keeps the first copy while a kept version still points to it', () => {
    const rows = [1, 2, 3, 4, 5, 6, 7].map((n) =>
      row(n, { originVersionId: 'v1' }),
    );
    expect(versionsToPrune(rows)).toEqual(['v2']);
    const moved = rows.map((r) =>
      r.versionNo > 2 ? { ...r, originVersionId: 'v3' } : r,
    );
    expect(versionsToPrune(moved).sort()).toEqual(['v1', 'v2']);
    expect(
      versionsToPrune([...moved, draft(8, { originVersionId: 'v1' })]),
    ).toEqual(['v2']);
  });

  it('drops a first copy that was never live once nothing points to it', () => {
    const copy = row(3, { publishedAt: null, originVersionId: 'v3' });
    const live = row(2, { status: 'PUBLISHED' });
    expect(
      versionsToPrune([live, copy, draft(4, { originVersionId: 'v3' })]),
    ).toEqual([]);
    expect(versionsToPrune([live, copy, draft(4)])).toEqual(['v3']);
  });

  it('never prunes a draft', () => {
    const rows = [draft(1), ...[2, 3, 4, 5, 6, 7].map((n) => row(n))];
    expect(versionsToPrune(rows)).toEqual(['v2']);
  });
});

describe('unused files of an event design', () => {
  const run = async (
    db: ReturnType<typeof makeDesignDb>,
    rowsBefore?: DesignRow[],
  ) =>
    removeUnusedAssets(
      db.prisma as never,
      EVENT,
      rowsBefore ?? (await lockDesignVersions(db.prisma as never, EVENT)),
      new Date(),
    );

  it('removes a file nothing has used for a day', async () => {
    const db = makeDesignDb();
    db.addAsset(1);
    db.addAsset(2);
    db.addAsset(3, 'image', { eventId: 'someone-else' });
    db.addVersion(1, 'PUBLISHED', {
      assets: [{ slot: 'image', order: 0, assetId: uuid(1) }],
    });
    await expect(run(db)).resolves.toEqual(['media/2']);
    expect(db.state.assets.map((a) => a.id)).toEqual([uuid(1), uuid(3)]);
  });

  it('keeps a file of an archived version or a draft', async () => {
    const db = makeDesignDb();
    db.addAsset(1);
    db.addAsset(2);
    db.addVersion(1, 'ARCHIVED', {
      assets: [{ slot: 'image', order: 0, assetId: uuid(1) }],
    });
    db.addVersion(2, 'DRAFT', {
      assets: [{ slot: 'image', order: 0, assetId: uuid(2) }],
    });
    await expect(run(db)).resolves.toEqual([]);
  });

  it('keeps a file that was in use until this request', async () => {
    const db = makeDesignDb();
    db.addAsset(1);
    db.addVersion(1, 'DRAFT', {
      assets: [{ slot: 'image', order: 0, assetId: uuid(1) }],
    });
    const before = db.state.versions.map((row) => ({ ...row }));
    db.state.versions[0].assets = [];
    await expect(run(db, before as never)).resolves.toEqual([]);
    expect(db.state.assets).toHaveLength(1);
  });

  it('keeps a fresh upload', async () => {
    const db = makeDesignDb();
    db.addAsset(1, 'image', { createdAt: ago(0.5) });
    db.addVersion(1, 'PUBLISHED');
    await expect(run(db)).resolves.toEqual([]);
  });

  it('keeps an old file that may have been taken out within the last day', async () => {
    const db = makeDesignDb();
    db.addAsset(1);
    db.addVersion(1, 'PUBLISHED');
    db.addVersion(2, 'DRAFT', { updatedAt: ago(1 / 24) });
    await expect(run(db)).resolves.toEqual([]);
    expect(db.state.assets).toHaveLength(1);
  });
});
