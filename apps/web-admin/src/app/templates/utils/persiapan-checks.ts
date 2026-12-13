import type { TemplateConfigV1 } from './template-studio-model';

/** True when the cover block has a visible button that opens the invitation. */
export function hasOpenCoverButton(config: TemplateConfigV1): boolean {
  const cover = config.blocks?.find((b) => b.kind === 'cover');
  if (!cover) return false;
  return cover.elements.some(
    (e) => e.kind === 'button' && e.buttonAction === 'open-cover' && !e.hidden,
  );
}
