import { BadRequestException } from '@nestjs/common';

export function isTemplateStudioV2Enabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.TEMPLATE_STUDIO_V2?.trim().toLowerCase();
  return raw === 'true' || raw === '1';
}

export function assertBlocksAllowed(
  config: { layoutMode?: string } | null | undefined,
  env: Record<string, string | undefined> = process.env,
): void {
  if (config?.layoutMode === 'blocks' && !isTemplateStudioV2Enabled(env)) {
    throw new BadRequestException('Block layout requires TEMPLATE_STUDIO_V2');
  }
}
