import { BadRequestException } from '@nestjs/common';
import { assertDraftLimit, MAX_INACTIVE_EVENTS } from './draft-limit';

describe('the limit of invitations that are not active yet', () => {
  const setup = (inactive: number) => {
    const statements: string[] = [];
    const $queryRaw = jest.fn((sql: TemplateStringsArray) => {
      const text = sql.join('?');
      statements.push(text);
      return Promise.resolve(
        text.includes('FROM events')
          ? Array.from({ length: inactive }, (_, i) => ({ id: `ev-${i}` }))
          : [{ id: 'client-1' }],
      );
    });
    return { tx: { $queryRaw } as never, statements };
  };

  it('allows one more below the limit', async () => {
    const { tx } = setup(MAX_INACTIVE_EVENTS - 1);
    await expect(assertDraftLimit(tx, 'client-1')).resolves.toBeUndefined();
  });

  it('refuses at the limit, with a code the website can recognise', async () => {
    const { tx } = setup(MAX_INACTIVE_EVENTS);
    const error = await assertDraftLimit(tx, 'client-1').catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      code: 'DRAFT_LIMIT',
      message: expect.stringContaining('5') as string,
    });
  });

  // Two orders at once would otherwise both see room for one more.
  it('locks the account before counting, and counts with a locking read', async () => {
    const { tx, statements } = setup(0);
    await assertDraftLimit(tx, 'client-1');
    expect(statements[0]).toMatch(/FROM client_accounts[\s\S]*FOR UPDATE/);
    expect(statements[1]).toMatch(/FROM events[\s\S]*FOR UPDATE/);
  });

  it('counts drafts without an order, but not what the team made or a cancelled order', async () => {
    const { tx, statements } = setup(0);
    await assertDraftLimit(tx, 'client-1');
    expect(statements[1]).toContain('LEFT JOIN orders');
    expect(statements[1]).toContain('o.id IS NULL');
    expect(statements[1]).toContain("e.description LIKE '[PENGAJUAN KLIEN%'");
    expect(statements[1]).not.toContain('CANCELLED');
  });
});
