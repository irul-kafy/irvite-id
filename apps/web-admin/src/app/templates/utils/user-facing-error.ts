export const NETWORK_ERROR_MESSAGE = 'Koneksi ke server terputus. Periksa internet lalu coba lagi.';

/** What `fetch` rejects with when the request itself fails (Chrome, Safari, Firefox wording). */
const FETCH_FAILURE = /failed to fetch|load failed|networkerror|network error|network request failed/i;

/**
 * Text to show for a failed studio action. A `fetch` failure becomes an Indonesian network
 * message. Any other TypeError is a code bug, not a lost connection: it goes to the console
 * and the caller's fallback is shown. Errors the studio threw itself carry user-facing text.
 */
export function userFacingError(error: unknown, fallback: string): string {
  if (error instanceof TypeError) {
    if (FETCH_FAILURE.test(error.message)) return NETWORK_ERROR_MESSAGE;
    console.error('[studio] unexpected error', error);
    return fallback;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
