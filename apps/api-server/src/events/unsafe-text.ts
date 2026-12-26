// eslint-disable-next-line no-control-regex
const UNSAFE_TEXT_CHARS = /[<>\u0000-\u001F\u007F]/g;

/**
 * Single-line text a client typed: drop HTML angle brackets and control
 * characters (defense in depth against stored XSS in admin print views), then
 * trim.
 */
export const stripUnsafeTextChars = (value: string): string =>
  value.replace(UNSAFE_TEXT_CHARS, '').trim();
