import type { TemplateConfigV1 } from './template-studio-model';

/** True when the cover block has a visible button that opens the invitation. */
export function hasOpenCoverButton(config: TemplateConfigV1): boolean {
  const cover = config.blocks?.find((b) => b.kind === 'cover');
  if (!cover) return false;
  return cover.elements.some(
    (e) => e.kind === 'button' && e.buttonAction === 'open-cover' && !e.hidden,
  );
}

/**
 * Checklist row "Ornamen & Dekorasi": uploaded ornament files, built-in library ornaments placed in
 * blocks, or animated layers all count as decoration.
 */
export function ornamentCheck(config: TemplateConfigV1, uploadedOrnaments: number): { done: boolean; subtitle: string } {
  const library = (config.blocks ?? []).reduce(
    (n, block) => n + block.elements.filter((e) => e.kind === 'ornament' && e.libraryKey !== undefined).length,
    0,
  );
  const layers = config.animatedLayers?.length ?? 0;
  return {
    done: uploadedOrnaments > 0 || library > 0 || layers > 0,
    subtitle: `${uploadedOrnaments} ornamen unggahan, ${library} hiasan bawaan, ${layers} layer`,
  };
}
