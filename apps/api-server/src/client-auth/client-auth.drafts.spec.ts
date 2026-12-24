import { NotFoundException } from '@nestjs/common';
import { ClientAuthService } from './client-auth.service';

describe('client drafts', () => {
  const findMany = jest.fn().mockResolvedValue([]);
  const findFirst = jest.fn();
  const service = new ClientAuthService(
    { clientDraft: { findMany, findFirst } } as never,
    {} as never,
    {} as never,
  );

  beforeEach(() => jest.clearAllMocks());

  // Drafts carry photos. All of them in one reply would pass Vercel's 4.5 MB limit.
  it('lists drafts without their contents', async () => {
    await service.listDrafts('client-1');

    const [query] = findMany.mock.calls[0] as [
      { where: unknown; select: Record<string, boolean> },
    ];
    expect(query.where).toEqual({ clientAccountId: 'client-1' });
    expect(query.select).toMatchObject({
      id: true,
      templateSlug: true,
      title: true,
      themeCode: true,
      updatedAt: true,
    });
    expect(query.select.customData).toBeUndefined();
    expect(query.select.customConfig).toBeUndefined();
  });

  it('returns one draft of the signed-in client, with its contents', async () => {
    findFirst.mockResolvedValue({ id: 'draft-1', customData: { a: 1 } });

    await expect(service.getDraft('client-1', 'draft-1')).resolves.toEqual({
      id: 'draft-1',
      customData: { a: 1 },
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'draft-1', clientAccountId: 'client-1' },
    });
  });

  it('does not reveal another client’s draft', async () => {
    findFirst.mockResolvedValue(null);

    await expect(service.getDraft('client-2', 'draft-1')).rejects.toThrow(
      NotFoundException,
    );
  });
});
