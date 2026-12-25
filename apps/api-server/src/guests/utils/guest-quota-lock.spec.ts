import { Prisma } from 'database';
import {
  countAllGuestsLocked,
  countQuotaGuestsLocked,
  lockEventOrderRow,
} from './guest-quota-lock';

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

  it('locks the order row of the event', async () => {
    const { tx, $queryRaw } = makeTx([{ id: 'order-1' }]);
    await lockEventOrderRow(tx, 'ev-1');
    expect(sentQuery($queryRaw)).toEqual({
      sql: 'SELECT id FROM orders WHERE event_id = ? FOR UPDATE',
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

  it('counts every guest of the event with a locking read', async () => {
    const { tx, $queryRaw } = makeTx([{ id: 'g-1' }]);
    await expect(countAllGuestsLocked(tx, 'ev-1')).resolves.toBe(1);
    expect(sentQuery($queryRaw)).toEqual({
      sql: 'SELECT id FROM guests WHERE event_id = ? FOR UPDATE',
      values: ['ev-1'],
    });
  });
});
