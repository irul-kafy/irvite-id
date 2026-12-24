const CLIENT_TOKEN_COOKIE = 'irvite_client_token';

/**
 * The website keeps the client's sign-in in this cookie and its proxy passes it on
 * with requests to the API. The value is a JWT, so it needs no decoding.
 */
export function readClientTokenCookie(
  cookieHeader: string | undefined,
): string | undefined {
  for (const part of cookieHeader?.split(';') ?? []) {
    const [name, ...value] = part.split('=');
    if (name.trim() === CLIENT_TOKEN_COOKIE) {
      return value.join('=').trim() || undefined;
    }
  }
  return undefined;
}
