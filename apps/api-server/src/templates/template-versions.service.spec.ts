import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, TemplateVersionStatus } from 'database';
import type { TemplateConfigDto } from './dto/template-config.dto';
import { TemplateVersionsController } from './template-versions.controller';
import { TemplateVersionsService } from './template-versions.service';

function makeValidConfig(primaryColor = '#19382C'): TemplateConfigDto {
  return {
    version: 1,
    theme: {
      primaryColor,
      secondaryColor: '#C5A365',
      backgroundColor: '#F3F6F4',
      textColor: '#1E293B',
    },
    typography: {
      headingFont: 'PLAYFAIR_DISPLAY' as TemplateConfigDto['typography']['headingFont'],
      bodyFont: 'INTER' as TemplateConfigDto['typography']['bodyFont'],
    },
    sections: [
      { id: 'hero', enabled: true, order: 0, variant: 'default' },
      { id: 'eventDetails', enabled: true, order: 1, variant: 'default' },
      { id: 'rsvp', enabled: true, order: 2, variant: 'default' },
      { id: 'closing', enabled: true, order: 3, variant: 'default' },
    ] as TemplateConfigDto['sections'],
  };
}

describe('TemplateVersionsService (P0 Foundation)', () => {
  let service: TemplateVersionsService;
  let prisma: {
    template: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    templateVersion: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      count: jest.Mock;
      aggregate: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
  };
  let activityLogs: { record: jest.Mock };

  beforeEach(() => {
    prisma = {
      template: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      templateVersion: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        aggregate: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: typeof prisma) => unknown) => cb(prisma)),
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    activityLogs = { record: jest.fn() };
    service = new TemplateVersionsService(
      prisma as never,
      activityLogs as never,
    );
  });

  it('creates a new DRAFT version cloned from the latest PUBLISHED version', async () => {
    const pubConfig = makeValidConfig('#19382C');
    prisma.template.findUnique.mockResolvedValue({
      id: 'tpl-1',
      name: 'Royal Emerald',
      config: pubConfig,
    });
    prisma.templateVersion.findFirst.mockResolvedValue({
      id: 'tv-1',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.PUBLISHED,
      config: pubConfig,
    });
    prisma.templateVersion.aggregate.mockResolvedValue({
      _max: { versionNo: 2 },
    });
    prisma.templateVersion.create.mockImplementation(async ({ data }) => ({
      id: 'tv-draft-3',
      ...data,
      createdAt: new Date('2026-12-06T10:00:00.000Z'),
      updatedAt: new Date('2026-12-06T10:00:00.000Z'),
    }));

    const draft = await service.createDraftFromPublished(
      'tpl-1',
      {},
      { id: 'editor-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR },
    );

    expect(draft.versionNo).toBe(3);
    expect(draft.status).toBe(TemplateVersionStatus.DRAFT);
    expect(draft.config).toEqual(pubConfig);
    expect(activityLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'TEMPLATE_VERSION_DRAFT_CREATE',
        entityId: 'tv-draft-3',
      }),
    );
  });

  it('throws NotFoundException when creating draft for missing template', async () => {
    prisma.template.findUnique.mockResolvedValue(null);
    await expect(
      service.createDraftFromPublished('missing-tpl', {}),
    ).rejects.toThrow(NotFoundException);
  });

  it('enforces PUBLISHED immutability: rejects saveDraft on PUBLISHED, IN_REVIEW, and ARCHIVED versions', async () => {
    const nextCfg = makeValidConfig('#224433');

    for (const lockedStatus of [
      TemplateVersionStatus.PUBLISHED,
      TemplateVersionStatus.IN_REVIEW,
      TemplateVersionStatus.ARCHIVED,
    ]) {
      prisma.templateVersion.updateMany.mockResolvedValue({ count: 0 });
      prisma.templateVersion.findFirst.mockResolvedValue({
        id: 'tv-pub',
        templateId: 'tpl-1',
        versionNo: 1,
        status: lockedStatus,
        config: makeValidConfig(),
        updatedAt: new Date('2026-12-06T10:00:00.000Z'),
      });

      await expect(
        service.saveDraft(
          'tpl-1',
          'tv-pub',
          {
            config: nextCfg,
            expectedUpdatedAt: '2026-12-06T10:00:00.000Z',
          },
          { id: 'sa-1', email: 'sa@irvite.id', role: Role.SUPER_ADMIN },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.templateVersion.update).not.toHaveBeenCalled();
    }
  });

  it('detects concurrent edits via atomic updateMany(count=0) and throws ConflictException (409)', async () => {
    prisma.templateVersion.updateMany.mockResolvedValue({ count: 0 });
    prisma.templateVersion.findFirst.mockResolvedValue({
      id: 'tv-draft',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.DRAFT,
      config: makeValidConfig(),
      updatedAt: new Date('2026-12-06T10:05:00.000Z'),
    });

    await expect(
      service.saveDraft(
        'tpl-1',
        'tv-draft',
        {
          config: makeValidConfig('#335544'),
          expectedUpdatedAt: '2026-12-06T10:00:00.000Z',
        },
        { id: 'ed-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR },
      ),
    ).rejects.toThrow(ConflictException);

    expect(prisma.templateVersion.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'tv-draft',
          templateId: 'tpl-1',
          status: TemplateVersionStatus.DRAFT,
          updatedAt: new Date('2026-12-06T10:00:00.000Z'),
        },
      }),
    );
    expect(prisma.templateVersion.update).not.toHaveBeenCalled();
  });

  it('saves DRAFT atomically via updateMany when expectedUpdatedAt matches and config is valid', async () => {
    const updatedCfg = makeValidConfig('#112233');
    const stamp = new Date('2026-12-06T10:05:00.000Z');
    prisma.templateVersion.updateMany.mockResolvedValue({ count: 1 });
    prisma.templateVersion.findFirst.mockResolvedValue({
      id: 'tv-draft',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.DRAFT,
      config: updatedCfg,
      changelog: 'Adjusted palette',
      updatedAt: new Date('2026-12-06T10:06:00.000Z'),
    });

    const saved = await service.saveDraft(
      'tpl-1',
      'tv-draft',
      {
        config: updatedCfg,
        expectedUpdatedAt: stamp.toISOString(),
        changelog: 'Adjusted palette',
      },
      { id: 'ed-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR },
    );

    expect(saved.config).toEqual(updatedCfg);
    expect(saved.changelog).toBe('Adjusted palette');
    expect(prisma.templateVersion.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.templateVersion.update).not.toHaveBeenCalled();
  });

  it('submits DRAFT to IN_REVIEW and blocks submitting PUBLISHED', async () => {
    prisma.templateVersion.findFirst.mockResolvedValueOnce({
      id: 'tv-draft',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.DRAFT,
      config: makeValidConfig(),
    });
    prisma.templateVersion.update.mockResolvedValueOnce({
      id: 'tv-draft',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.IN_REVIEW,
    });

    const inReview = await service.submitForReview('tpl-1', 'tv-draft', {
      id: 'ed-1',
      email: 'ed@irvite.id',
      role: Role.TEMPLATE_EDITOR,
    });
    expect(inReview.status).toBe(TemplateVersionStatus.IN_REVIEW);

    prisma.templateVersion.findFirst.mockResolvedValueOnce({
      id: 'tv-pub',
      templateId: 'tpl-1',
      versionNo: 1,
      status: TemplateVersionStatus.PUBLISHED,
      config: makeValidConfig(),
    });
    await expect(
      service.submitForReview('tpl-1', 'tv-pub', {
        id: 'ed-1',
        email: 'ed@irvite.id',
        role: Role.TEMPLATE_EDITOR,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('restricts publishVersion to SUPER_ADMIN, archives previous PUBLISHED, and blocks re-publishing PUBLISHED', async () => {
    const reviewConfig = makeValidConfig('#19382C');
    prisma.templateVersion.findFirst.mockResolvedValue({
      id: 'tv-2',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.IN_REVIEW,
      config: reviewConfig,
    });

    await expect(
      service.publishVersion(
        'tpl-1',
        'tv-2',
        {},
        { id: 'ed-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR },
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.templateVersion.updateMany.mockResolvedValue({ count: 1 });
    prisma.templateVersion.update.mockImplementation(async ({ data }) => ({
      id: 'tv-2',
      templateId: 'tpl-1',
      versionNo: 2,
      config: reviewConfig,
      ...data,
    }));
    prisma.template.update.mockResolvedValue({ id: 'tpl-1' });

    const pub = await service.publishVersion(
      'tpl-1',
      'tv-2',
      { changelog: 'Release v2' },
      { id: 'sa-1', email: 'sa@irvite.id', role: Role.SUPER_ADMIN },
    );

    expect(pub.status).toBe(TemplateVersionStatus.PUBLISHED);
    expect(pub.publishedAt).toBeInstanceOf(Date);
    expect(prisma.templateVersion.updateMany).toHaveBeenCalledWith({
      where: {
        templateId: 'tpl-1',
        status: TemplateVersionStatus.PUBLISHED,
        id: { not: 'tv-2' },
      },
      data: { status: TemplateVersionStatus.ARCHIVED },
    });
    expect(prisma.template.update).toHaveBeenCalledWith({
      where: { id: 'tpl-1' },
      data: { config: reviewConfig },
    });

    // Re-publishing an already PUBLISHED version is blocked
    prisma.templateVersion.findFirst.mockResolvedValueOnce({
      id: 'tv-2',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.PUBLISHED,
      config: reviewConfig,
    });
    await expect(
      service.publishVersion(
        'tpl-1',
        'tv-2',
        {},
        { id: 'sa-1', email: 'sa@irvite.id', role: Role.SUPER_ADMIN },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rolls back by creating a new PUBLISHED version from historical version without mutating old version config', async () => {
    const oldConfig = makeValidConfig('#443322');
    prisma.templateVersion.findFirst.mockResolvedValue({
      id: 'tv-1',
      templateId: 'tpl-1',
      versionNo: 1,
      status: TemplateVersionStatus.ARCHIVED,
      config: oldConfig,
    });

    await expect(
      service.rollbackToVersion(
        'tpl-1',
        'tv-1',
        {},
        { id: 'ed-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR },
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.templateVersion.aggregate.mockResolvedValue({
      _max: { versionNo: 3 },
    });
    prisma.templateVersion.updateMany.mockResolvedValue({ count: 1 });
    prisma.templateVersion.create.mockImplementation(async ({ data }) => ({
      id: 'tv-4',
      ...data,
    }));
    prisma.template.update.mockResolvedValue({ id: 'tpl-1' });

    const rolled = await service.rollbackToVersion(
      'tpl-1',
      'tv-1',
      {},
      { id: 'sa-1', email: 'sa@irvite.id', role: Role.SUPER_ADMIN },
    );

    expect(rolled.versionNo).toBe(4);
    expect(rolled.status).toBe(TemplateVersionStatus.PUBLISHED);
    expect(rolled.config).toEqual(oldConfig);
    expect(rolled.changelog).toBe('Rollback to v1');
    expect(prisma.templateVersion.update).not.toHaveBeenCalled();
  });

  it.each(['publishVersion', 'rollbackToVersion'] as const)(
    '%s locks the template row before touching its versions, like a studio order does',
    async (method) => {
      const locked: string[] = [];
      prisma.$queryRaw.mockImplementation(
        async (sql: TemplateStringsArray, id: string) => {
          locked.push(`${sql.join('?')} ${id}`);
          return [];
        },
      );
      prisma.templateVersion.findFirst.mockResolvedValue({
        id: 'tv-2',
        templateId: 'tpl-1',
        versionNo: 2,
        status:
          method === 'publishVersion'
            ? TemplateVersionStatus.DRAFT
            : TemplateVersionStatus.ARCHIVED,
        config: makeValidConfig('#19382C'),
      });
      const lockedAt: number[] = [];
      const track = (value: unknown) => async () => {
        lockedAt.push(locked.length);
        return value;
      };
      prisma.templateVersion.aggregate.mockImplementation(
        track({ _max: { versionNo: 2 } }),
      );
      prisma.templateVersion.updateMany.mockImplementation(track({ count: 1 }));
      prisma.templateVersion.update.mockImplementation(track({ id: 'tv-2' }));
      prisma.templateVersion.create.mockImplementation(track({ id: 'tv-3' }));

      await service[method](
        'tpl-1',
        'tv-2',
        {},
        { id: 'sa-1', email: 'sa@irvite.id', role: Role.SUPER_ADMIN },
      );

      expect(locked).toEqual([
        expect.stringMatching(/FROM templates WHERE id = \? FOR UPDATE tpl-1/),
      ]);
      expect(lockedAt.length).toBeGreaterThan(0);
      expect(lockedAt.every((n) => n === 1)).toBe(true);
    },
  );

  it('race test: concurrent saveDraft calls with identical expectedUpdatedAt allow only one winner and reject loser with 409', async () => {
    const initialStamp = new Date('2026-12-06T12:00:00.000Z');
    let storedRow = {
      id: 'tv-race',
      templateId: 'tpl-1',
      versionNo: 2,
      status: TemplateVersionStatus.DRAFT,
      config: makeValidConfig('#19382C'),
      changelog: null as string | null,
      updatedAt: initialStamp,
    };

    prisma.templateVersion.updateMany.mockImplementation(
      async ({
        where,
        data,
      }: {
        where: {
          id: string;
          templateId: string;
          status: TemplateVersionStatus;
          updatedAt: Date;
        };
        data: { config: TemplateConfigDto; updatedAt: Date; changelog?: string | null };
      }) => {
        if (
          where.id === storedRow.id &&
          where.templateId === storedRow.templateId &&
          where.status === storedRow.status &&
          where.updatedAt.getTime() === storedRow.updatedAt.getTime()
        ) {
          storedRow = {
            ...storedRow,
            config: data.config,
            updatedAt:
              data.updatedAt.getTime() === storedRow.updatedAt.getTime()
                ? new Date(storedRow.updatedAt.getTime() + 1)
                : data.updatedAt,
            changelog:
              data.changelog !== undefined ? data.changelog : storedRow.changelog,
          };
          return { count: 1 };
        }
        return { count: 0 };
      },
    );
    prisma.templateVersion.findFirst.mockImplementation(async () => storedRow);

    const results = await Promise.allSettled([
      service.saveDraft(
        'tpl-1',
        'tv-race',
        {
          config: makeValidConfig('#114422'),
          expectedUpdatedAt: initialStamp.toISOString(),
          changelog: 'Writer A',
        },
        { id: 'ed-a', email: 'a@irvite.id', role: Role.TEMPLATE_EDITOR },
      ),
      service.saveDraft(
        'tpl-1',
        'tv-race',
        {
          config: makeValidConfig('#441122'),
          expectedUpdatedAt: initialStamp.toISOString(),
          changelog: 'Writer B',
        },
        { id: 'ed-b', email: 'b@irvite.id', role: Role.TEMPLATE_EDITOR },
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
  });

  it('race test: two simultaneous createDraftFromPublished calls leave one draft, and exhausted retries answer 409', async () => {
    const pubConfig = makeValidConfig('#19382C');
    prisma.template.findUnique.mockResolvedValue({
      id: 'tpl-1',
      name: 'Royal Emerald',
      config: pubConfig,
    });
    prisma.templateVersion.findFirst.mockResolvedValue({
      id: 'tv-1',
      templateId: 'tpl-1',
      versionNo: 1,
      status: TemplateVersionStatus.PUBLISHED,
      config: pubConfig,
    });

    // Simulate two concurrent draft creations both seeing max=1 initially:
    // the first create(v2) wins; the second create(v2) hits P2002, retries, now sees the
    // winner's draft and is refused, because a template has one current draft at a time.
    const usedNumbers = new Set<number>([1]);
    prisma.templateVersion.aggregate.mockImplementation(async () => ({
      _max: { versionNo: Math.max(...Array.from(usedNumbers)) },
    }));
    prisma.templateVersion.count.mockImplementation(() =>
      Promise.resolve(usedNumbers.size - 1),
    );
    prisma.templateVersion.create.mockImplementation(
      async ({ data }: { data: { versionNo: number; templateId: string } }) => {
        if (usedNumbers.has(data.versionNo)) {
          throw new Prisma.PrismaClientKnownRequestError(
            'Unique constraint failed',
            { code: 'P2002', clientVersion: '5.22.0' },
          );
        }
        usedNumbers.add(data.versionNo);
        return { id: `tv-${data.versionNo}`, ...data };
      },
    );

    const results = await Promise.allSettled([
      service.createDraftFromPublished('tpl-1', {}),
      service.createDraftFromPublished('tpl-1', {}),
    ]);
    const created = results.filter((r) => r.status === 'fulfilled');
    const refused = results.filter((r) => r.status === 'rejected');
    expect(created).toHaveLength(1);
    expect(created[0].value.versionNo).toBe(2);
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toBeInstanceOf(ConflictException);
    expect(
      (refused[0].reason as ConflictException).getResponse(),
    ).toMatchObject({
      code: 'VERSION_CONFLICT',
    });
    expect(prisma.templateVersion.create).toHaveBeenCalledTimes(2);

    prisma.templateVersion.count.mockResolvedValue(0);
    // Exhausted retries -> 409 ConflictException
    prisma.templateVersion.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '5.22.0',
      }),
    );
    await expect(
      service.createDraftFromPublished('tpl-1', {}),
    ).rejects.toThrow(ConflictException);
  });

  it('awaits activityLogs.record and catches rejections with a logger warning without failing the action', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    try {
      const cfg = makeValidConfig('#19382C');
      const stamp = new Date('2026-12-06T12:00:00.000Z');
      prisma.template.findUnique.mockResolvedValue({
        id: 'tpl-1',
        name: 'Royal Emerald',
        config: cfg,
      });
      prisma.templateVersion.findFirst.mockResolvedValue({
        id: 'tv-1',
        templateId: 'tpl-1',
        versionNo: 1,
        status: TemplateVersionStatus.DRAFT,
        config: cfg,
        updatedAt: stamp,
      });
      prisma.templateVersion.aggregate.mockResolvedValue({
        _max: { versionNo: 1 },
      });
      prisma.templateVersion.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({
            id: 'tv-2',
            ...data,
            updatedAt: stamp,
          }),
      );
      prisma.templateVersion.updateMany.mockResolvedValue({ count: 1 });
      prisma.templateVersion.update.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({
            id: 'tv-1',
            templateId: 'tpl-1',
            versionNo: 1,
            config: cfg,
            ...data,
          }),
      );
      prisma.template.update.mockResolvedValue({ id: 'tpl-1' });

      // 1. Verify await completion order before method resolves
      let logFinished = false;
      activityLogs.record.mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 15));
        logFinished = true;
      });

      await service.createDraftFromPublished(
        'tpl-1',
        {},
        { id: 'ed-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR },
      );
      expect(logFinished).toBe(true);

      // 2. Verify rejection is caught and logged as warning without failing actions
      activityLogs.record.mockRejectedValue(new Error('DB audit sink offline'));

      const saved = await service.saveDraft(
        'tpl-1',
        'tv-1',
        {
          config: cfg,
          expectedUpdatedAt: stamp.toISOString(),
        },
        { id: 'ed-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR },
      );
      expect(saved.id).toBe('tv-1');

      const published = await service.publishVersion(
        'tpl-1',
        'tv-1',
        {},
        { id: 'sa-1', email: 'sa@irvite.id', role: Role.SUPER_ADMIN },
      );
      expect(published.status).toBe(TemplateVersionStatus.PUBLISHED);

      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('DB audit sink offline'),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('paginates listVersions without returning full config and exposes single version config via getVersion', async () => {
    const fullCfg = makeValidConfig('#19382C');
    prisma.template.findUnique.mockResolvedValue({
      id: 'tpl-1',
      name: 'Royal Emerald',
      config: fullCfg,
    });
    const summaryRows = [
      {
        id: 'tv-3',
        templateId: 'tpl-1',
        versionNo: 3,
        status: TemplateVersionStatus.DRAFT,
        createdBy: 'ed-1',
        createdAt: new Date('2026-12-08T10:00:00.000Z'),
        updatedAt: new Date('2026-12-08T10:05:00.000Z'),
        publishedAt: null,
        changelog: 'Draft v3',
      },
      {
        id: 'tv-2',
        templateId: 'tpl-1',
        versionNo: 2,
        status: TemplateVersionStatus.PUBLISHED,
        createdBy: 'sa-1',
        createdAt: new Date('2026-12-07T10:00:00.000Z'),
        updatedAt: new Date('2026-12-07T10:00:00.000Z'),
        publishedAt: new Date('2026-12-07T10:00:00.000Z'),
        changelog: 'Release v2',
      },
    ];
    prisma.templateVersion.findMany.mockResolvedValue(summaryRows);
    prisma.templateVersion.count.mockResolvedValue(5);

    const controller = new TemplateVersionsController(service);
    const listed = await controller.listVersions('tpl-1', {
      page: 2,
      limit: 2,
    });

    expect(prisma.templateVersion.findMany).toHaveBeenCalledWith({
      where: { templateId: 'tpl-1' },
      skip: 2,
      take: 2,
      orderBy: { versionNo: 'desc' },
      select: {
        id: true,
        templateId: true,
        versionNo: true,
        status: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        publishedAt: true,
        changelog: true,
      },
    });
    const findManyCallArg = (
      prisma.templateVersion.findMany.mock.calls[0] as [
        { select: Record<string, unknown> },
      ]
    )[0];
    expect(findManyCallArg.select.config).toBeUndefined();
    expect(listed).toEqual({
      data: summaryRows,
      meta: {
        total: 5,
        page: 2,
        limit: 2,
        lastPage: 3,
      },
    });
    for (const item of listed.data) {
      expect('config' in item).toBe(false);
    }

    // Separate single-version endpoint returns full config
    prisma.templateVersion.findFirst.mockResolvedValueOnce({
      ...summaryRows[1],
      config: fullCfg,
    });
    const single = await controller.getVersion('tpl-1', 'tv-2');
    expect(prisma.templateVersion.findFirst).toHaveBeenCalledWith({
      where: { id: 'tv-2', templateId: 'tpl-1' },
    });
    expect(single.config).toEqual(fullCfg);

    // Missing version throws 404
    prisma.templateVersion.findFirst.mockResolvedValueOnce(null);
    await expect(controller.getVersion('tpl-1', 'tv-missing')).rejects.toThrow(
      NotFoundException,
    );
  });
});
