import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Role, TemplateVersionStatus } from 'database';
import { SaveDraftVersionDto } from './dto/template-version.dto';
import type { TemplateConfigDto } from './dto/template-config.dto';
import { TemplateVersionsService } from './template-versions.service';

const config = {
  version: 1,
  theme: {
    primaryColor: '#19382C',
    secondaryColor: '#C5A365',
    backgroundColor: '#F3F6F4',
    textColor: '#1E293B',
  },
  typography: { headingFont: 'PLAYFAIR_DISPLAY', bodyFont: 'INTER' },
  sections: [
    { id: 'hero', enabled: true, order: 0, variant: 'default' },
    { id: 'eventDetails', enabled: true, order: 1, variant: 'default' },
    { id: 'rsvp', enabled: true, order: 2, variant: 'default' },
    { id: 'closing', enabled: true, order: 3, variant: 'default' },
  ],
} as unknown as TemplateConfigDto;

const stamp = '2026-12-18T10:00:00.000Z';
const editor = { id: 'ed-1', email: 'ed@irvite.id', role: Role.TEMPLATE_EDITOR };

function setup(recentLog: { id: string } | null) {
  const prisma = {
    templateVersion: {
      updateMany: jest.fn(async () => ({ count: 1 })),
      findFirst: jest.fn(async () => ({
        id: 'tv-2',
        templateId: 'tpl-1',
        versionNo: 2,
        status: TemplateVersionStatus.DRAFT,
        config,
        updatedAt: new Date(stamp),
      })),
    },
    activityLog: { findFirst: jest.fn(async () => recentLog) },
  };
  const activityLogs = { record: jest.fn(async () => undefined) };
  const service = new TemplateVersionsService(prisma as never, activityLogs as never);
  return { prisma, activityLogs, service };
}

describe('saveDraft activity log coalescing for autosave (M2)', () => {
  it('autosave with a row by the same user for this draft in the last 10 minutes → no new row', async () => {
    const { prisma, activityLogs, service } = setup({ id: 'log-1' });
    const before = Date.now();
    await service.saveDraft('tpl-1', 'tv-2', { config, expectedUpdatedAt: stamp, autosave: true }, editor);
    expect(activityLogs.record).not.toHaveBeenCalled();
    const [[query]] = prisma.activityLog.findFirst.mock.calls as unknown as [
      [{ where: { action: string; entityId: string; actorUserId: string; createdAt: { gte: Date } } }],
    ];
    expect(query.where).toEqual(
      expect.objectContaining({
        action: 'TEMPLATE_VERSION_DRAFT_SAVE',
        entityType: 'TemplateVersion',
        entityId: 'tv-2',
        actorUserId: 'ed-1',
      }),
    );
    const windowMs = before - query.where.createdAt.gte.getTime();
    expect(windowMs).toBeGreaterThanOrEqual(10 * 60 * 1000 - 50);
    expect(windowMs).toBeLessThanOrEqual(10 * 60 * 1000 + 50);
  });

  it('autosave with no recent row → records one', async () => {
    const { activityLogs, service } = setup(null);
    await service.saveDraft('tpl-1', 'tv-2', { config, expectedUpdatedAt: stamp, autosave: true }, editor);
    expect(activityLogs.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TEMPLATE_VERSION_DRAFT_SAVE', entityId: 'tv-2' }),
    );
  });

  it('a manual save always records, without looking up recent rows', async () => {
    const { prisma, activityLogs, service } = setup({ id: 'log-1' });
    await service.saveDraft('tpl-1', 'tv-2', { config, expectedUpdatedAt: stamp }, editor);
    expect(activityLogs.record).toHaveBeenCalledTimes(1);
    expect(prisma.activityLog.findFirst).not.toHaveBeenCalled();
  });

  it('if the lookup fails, the row is recorded anyway (audit is never lost)', async () => {
    const { prisma, activityLogs, service } = setup(null);
    prisma.activityLog.findFirst.mockRejectedValueOnce(new Error('db down'));
    await service.saveDraft('tpl-1', 'tv-2', { config, expectedUpdatedAt: stamp, autosave: true }, editor);
    expect(activityLogs.record).toHaveBeenCalledTimes(1);
  });

  it('autosave without an actor records (nothing to coalesce by)', async () => {
    const { activityLogs, service } = setup({ id: 'log-1' });
    await service.saveDraft('tpl-1', 'tv-2', { config, expectedUpdatedAt: stamp, autosave: true });
    expect(activityLogs.record).toHaveBeenCalledTimes(1);
  });

  it('DTO: autosave is optional and must be a boolean', async () => {
    const ok = plainToInstance(SaveDraftVersionDto, { config, expectedUpdatedAt: stamp });
    const okFlag = plainToInstance(SaveDraftVersionDto, { config, expectedUpdatedAt: stamp, autosave: true });
    const bad = plainToInstance(SaveDraftVersionDto, { config, expectedUpdatedAt: stamp, autosave: 'yes' });
    const field = (errors: Awaited<ReturnType<typeof validate>>) => errors.map((e) => e.property);
    expect(field(await validate(ok))).not.toContain('autosave');
    expect(field(await validate(okFlag))).not.toContain('autosave');
    expect(field(await validate(bad))).toContain('autosave');
  });
});
