// The live endpoint answers 409 for an event that cannot take check-ins.
const BLOCKED_MESSAGES = new Map<string, string>([
  [
    'Event is not PUBLISHED',
    'Acara ini belum dipublikasikan. Monitor kehadiran aktif setelah acara dipublikasikan.',
  ],
  [
    'Event has expired',
    'Masa aktif acara ini sudah berakhir, jadi monitor kehadiran tidak tersedia.',
  ],
]);

export function liveBlockedMessage(status: number, apiMessage: unknown): string | null {
  if (status !== 409 || typeof apiMessage !== 'string') return null;
  return BLOCKED_MESSAGES.get(apiMessage) ?? null;
}
