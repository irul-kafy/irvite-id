type SetText = (next: (now: string) => string) => void;

// Fills the order form from the signed-in account without overwriting typed text.
export function fillContactFromAccount(
  client: { name?: string | null; phone?: string | null },
  setName: SetText,
  setWhatsapp: SetText,
): void {
  setName((now) => now || client.name || '');
  setWhatsapp((now) => now || client.phone || '');
}
