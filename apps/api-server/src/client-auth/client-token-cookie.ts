const CLIENT_TOKEN_COOKIE = 'irvite_client_token';

/** The client's token of a request: sent by the website's server, or in its cookie. */
export function readClientToken(headers: {
  authorization?: string;
  cookie?: string;
}): string | undefined {
  const [scheme, token] = headers.authorization?.split(' ') ?? [];
  return scheme?.toLowerCase() === 'bearer'
    ? token || undefined
    : readClientTokenCookie(headers.cookie);
}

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
