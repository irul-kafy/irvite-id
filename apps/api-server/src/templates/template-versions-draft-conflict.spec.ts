import { ConflictException } from '@nestjs/common';
import { Prisma, TemplateVersionStatus } from 'database';
import { TemplateVersionsService } from './template-versions.service';

interface Row {
  id: string;
  templateId: string;
  versionNo: number;
  status: TemplateVersionStatus;
  config: unknown;
}

interface Where {
  templateId?: string;
  status?: TemplateVersionStatus;
  versionNo?: { gt?: number };
}

/**
 * In-memory template_versions with the real unique (templateId, versionNo) constraint.
 * Every call resolves on a later microtask, so Promise.all interleaves two requests step by step.
 */
function makeStore(initial: Row[]) {
  const rows = [...initial];
  const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
  const matches = (row: Row, where: Where) =>
    (where.templateId === undefined || row.templateId === where.templateId) &&
    (where.status === undefined || row.status === where.status) &&
    (where.versionNo?.gt === undefined || row.versionNo > where.versionNo.gt);

  const prisma = {
    template: {
      findUnique: jest.fn(async () => {
        await tick();
        return { id: 'tpl-1', name: 'T', config: { version: 1 } };
      }),
    },
    templateVersion: {
      findFirst: jest.fn(async ({ where }: { where: Where }) => {
        await tick();
        return (
          rows
            .filter((row) => matches(row, where))
            .sort((a, b) => b.versionNo - a.versionNo)[0] ?? null
        );
      }),
      aggregate: jest.fn(async ({ where }: { where: Where }) => {
        await tick();
        const nos = rows.filter((row) => matches(row, where)).map((row) => row.versionNo);
        return { _max: { versionNo: nos.length ? Math.max(...nos) : null } };
      }),
      count: jest.fn(async ({ where }: { where: Where }) => {
        await tick();
        return rows.filter((row) => matches(row, where)).length;
      }),
      create: jest.fn(async ({ data }: { data: Omit<Row, 'id'> }) => {
        await tick();
        if (rows.some((row) => row.templateId === data.templateId && row.versionNo === data.versionNo)) {
          throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002',
            clientVersion: '5.22.0',
          });
        }
        const row: Row = { ...data, id: `tv-${data.versionNo}` };
        rows.push(row);
        return row;
      }),
    },
  };
  return { prisma, rows };
}

const published = (versionNo: number): Row => ({
  id: `tv-${versionNo}`,
  templateId: 'tpl-1',
  versionNo,
  status: TemplateVersionStatus.PUBLISHED,
  config: { version: 1 },
});
const draft = (versionNo: number): Row => ({ ...published(versionNo), status: TemplateVersionStatus.DRAFT });

async function conflictBody(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ConflictException);
    return (error as ConflictException).getResponse();
  }
  throw new Error('expected a ConflictException');
}

describe('TemplateVersionsService.createDraftFromPublished: one current draft per template', () => {
  it('creates a draft when the template has none', async () => {
    const { prisma, rows } = makeStore([published(1)]);
    const service = new TemplateVersionsService(prisma as never);
    const created = await service.createDraftFromPublished('tpl-1', {});
    expect(created.versionNo).toBe(2);
    expect(rows.filter((row) => row.status === TemplateVersionStatus.DRAFT)).toHaveLength(1);
  });

  it('rejects a second draft with the same 409 VERSION_CONFLICT code the draft PATCH uses', async () => {
    const { prisma, rows } = makeStore([published(1), draft(2)]);
    const service = new TemplateVersionsService(prisma as never);
    const body = await conflictBody(service.createDraftFromPublished('tpl-1', {}));
    expect(body).toEqual(expect.objectContaining({ code: 'VERSION_CONFLICT' }));
    expect(rows).toHaveLength(2);
    expect(prisma.templateVersion.create).not.toHaveBeenCalled();
  });

  it('still creates a fresh draft when the only draft is older than the published version (stale)', async () => {
    const { prisma } = makeStore([draft(1), published(2)]);
    const service = new TemplateVersionsService(prisma as never);
    const created = await service.createDraftFromPublished('tpl-1', {});
    expect(created.versionNo).toBe(3);
  });

  it('two tabs racing with no draft: exactly one draft is created, the other gets 409 VERSION_CONFLICT', async () => {
    const { prisma, rows } = makeStore([published(1)]);
    const service = new TemplateVersionsService(prisma as never);
    const results = await Promise.allSettled([
      service.createDraftFromPublished('tpl-1', {}),
      service.createDraftFromPublished('tpl-1', {}),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect((rejected[0].reason as ConflictException).getResponse()).toEqual(
      expect.objectContaining({ code: 'VERSION_CONFLICT' }),
    );
    expect(rows.filter((row) => row.status === TemplateVersionStatus.DRAFT)).toHaveLength(1);
  });

  it('three tabs racing still leave exactly one draft', async () => {
    const { prisma, rows } = makeStore([published(4)]);
    const service = new TemplateVersionsService(prisma as never);
    const results = await Promise.allSettled([
      service.createDraftFromPublished('tpl-1', {}),
      service.createDraftFromPublished('tpl-1', {}),
      service.createDraftFromPublished('tpl-1', {}),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(rows.filter((row) => row.status === TemplateVersionStatus.DRAFT)).toHaveLength(1);
  });
});
