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
