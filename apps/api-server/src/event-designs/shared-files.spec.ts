/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument */
import { deleteUnreferencedFiles, findReferencedKeys } from './shared-files';

const makePrisma = (template: string[], design: string[]): any => ({
  templateAsset: {
    findMany: jest
      .fn()
      .mockResolvedValue(template.map((storageKey) => ({ storageKey }))),
  },
  eventDesignAsset: {
    findMany: jest
      .fn()
      .mockResolvedValue(design.map((storageKey) => ({ storageKey }))),
  },
});

describe('files shared by templates and invitations', () => {
  it('deletes only what no template and no invitation uses', async () => {
    const storage = { deleteFile: jest.fn().mockResolvedValue(undefined) };
    const logger = { warn: jest.fn() };
    await deleteUnreferencedFiles(
      makePrisma(['a'], ['b']),
      storage,
      ['a', 'b', 'c'],
      logger,
    );
    expect(storage.deleteFile.mock.calls).toEqual([['c']]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('deletes nothing when the check fails', async () => {
    const prisma = makePrisma([], []);
    prisma.eventDesignAsset.findMany.mockRejectedValue(new Error('db down'));
    const storage = { deleteFile: jest.fn() };
    const logger = { warn: jest.fn() };
    await deleteUnreferencedFiles(prisma, storage, ['a'], logger);
    expect(storage.deleteFile).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('reports files that could not be removed without failing', async () => {
    const storage = { deleteFile: jest.fn().mockRejectedValue(new Error('x')) };
    const logger = { warn: jest.fn() };
    await expect(
      deleteUnreferencedFiles(makePrisma([], []), storage, ['a'], logger),
    ).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('asks the database nothing without keys, and matches keys exactly', async () => {
    const prisma = makePrisma(['media/A.png'], []);
    await expect(findReferencedKeys(prisma, [])).resolves.toEqual(new Set());
    expect(prisma.templateAsset.findMany).not.toHaveBeenCalled();
    // The database compares case-insensitively, the file store does not
    await expect(findReferencedKeys(prisma, ['media/a.png'])).resolves.toEqual(
      new Set(),
    );
  });
});
