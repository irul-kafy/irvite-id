export type GiftAccount = { bankName: string; accountNumber: string; accountName: string };

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Gift accounts of an event. The forms store `accountHolder`; older data has `accountName` or `owner`. */
export function readGiftAccounts(value: unknown): GiftAccount[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    const account = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const bankName = text(account.bankName);
    const accountNumber = text(account.accountNumber);
    if (!bankName || !accountNumber) return [];
    const accountName =
      text(account.accountHolder) || text(account.accountName) || text(account.owner) || 'Nama Pemilik';
    return [{ bankName, accountNumber, accountName }];
  });
}
