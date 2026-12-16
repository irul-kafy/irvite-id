export const NETWORK_ERROR_MESSAGE = 'Koneksi ke server terputus. Periksa internet lalu coba lagi.';

/**
 * Text to show for a failed studio action. `fetch` rejects with a TypeError carrying the
 * browser's own English text ("Failed to fetch", "Load failed"); that becomes an Indonesian
 * network message. Errors the studio threw itself already carry user-facing text.
 */
export function userFacingError(error: unknown, fallback: string): string {
  if (error instanceof TypeError) return NETWORK_ERROR_MESSAGE;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
