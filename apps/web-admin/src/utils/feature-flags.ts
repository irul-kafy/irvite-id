export function isTemplateStudioV2Enabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = (
    env.TEMPLATE_STUDIO_V2 ??
    env.NEXT_PUBLIC_TEMPLATE_STUDIO_V2 ??
    ''
  )
    .trim()
    .toLowerCase();
  return raw === 'true' || raw === '1';
}

/**
 * E-ticket module (prototype). Same rule as web-invitation: an explicit
 * NEXT_PUBLIC_ENABLE_TICKETING wins, otherwise off in production builds.
 */
export function isTicketingEnabled(
  flag: string | undefined = process.env.NEXT_PUBLIC_ENABLE_TICKETING,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  const raw = flag?.trim().toLowerCase();
  if (raw) return raw === 'true' || raw === '1' || raw === 'yes';
  return nodeEnv !== 'production';
}
