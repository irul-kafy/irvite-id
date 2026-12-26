import { Prisma } from 'database';
import { countQuotaGuestsLocked, lockEventRow } from './guest-quota-lock';

describe('guest quota lock', () => {
  const makeTx = (rows: { id: string }[]) => {
    const $queryRaw = jest.fn().mockResolvedValue(rows);
    return {
      $queryRaw,
      tx: { $queryRaw } as unknown as Prisma.TransactionClient,
    };
  };

  /** The only query sent: SQL text with `?` for bound values, and the values. */
  const sentQuery = ($queryRaw: jest.Mock) => {
    expect($queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = $queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    return { sql: strings.join('?').replace(/\s+/g, ' ').trim(), values };
  };

  it('locks the event row', async () => {
    const { tx, $queryRaw } = makeTx([{ id: 'ev-1' }]);
    await lockEventRow(tx, 'ev-1');
    expect(sentQuery($queryRaw)).toEqual({
      sql: 'SELECT id FROM events WHERE id = ? FOR UPDATE',
      values: ['ev-1'],
    });
  });

  // A plain SELECT reads the snapshot taken at BEGIN on TiDB, which is older
  // than the lock. Only a FOR UPDATE read sees what the previous holder wrote.
  it('counts quota guests with a locking read, without walk-ins and crew', async () => {
    const { tx, $queryRaw } = makeTx([{ id: 'g-1' }, { id: 'g-2' }]);
    await expect(countQuotaGuestsLocked(tx, 'ev-1')).resolves.toBe(2);
    expect(sentQuery($queryRaw)).toEqual({
      sql: "SELECT id FROM guests WHERE event_id = ? AND is_walk_in = false AND category <> 'CREW_VENDOR' FOR UPDATE",
      values: ['ev-1'],
    });
  });
});
