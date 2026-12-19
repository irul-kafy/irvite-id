import { isSafeHttpsUrl, isValidWhatsappPhone } from './interaction-rules';
import type { TemplateConfigV1 } from './template-studio-model';

/**
 * True when the cover block has a visible element that opens the invitation. Revision 2 (Fase D1):
 * an `openInvitation` interaction, which wins when present, or a legacy `open-cover` button.
 * Revision 1 never runs interactions, so only the legacy button counts there.
 */
export function hasOpenCoverButton(config: TemplateConfigV1): boolean {
  const cover = config.blocks?.find((b) => b.kind === 'cover');
  if (!cover) return false;
  const interactionsRun = config.renderRevision === 2;
  return cover.elements.some((e) => {
    if (e.hidden) return false;
    if (interactionsRun && e.interaction) return e.interaction.action === 'openInvitation';
    return e.kind === 'button' && e.buttonAction === 'open-cover';
  });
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

/**
 * Non-blocking readiness warnings for element click actions (one line per kind, not per element):
 * a jump to a deleted block, a WhatsApp action without a usable number, a link without an address.
 */
export function interactionWarnings(config: TemplateConfigV1): string[] {
  const blocks = config.blocks ?? [];
  const blockIds = new Set(blocks.map((b) => b.id));
  let danglingJump = false;
  let noPhone = false;
  let noUrl = false;
  let noCopyText = false;
  for (const block of blocks) {
    for (const e of block.elements) {
      // Hidden elements intentionally keep warning: they can be shown again later.
      const it = e.interaction;
      if (!it) continue;
      if (it.action === 'jumpToBlock' && (!it.blockId || !blockIds.has(it.blockId))) danglingJump = true;
      else if (it.action === 'whatsapp' && !isValidWhatsappPhone(it.phone)) noPhone = true;
      else if (it.action === 'openLink' && !isSafeHttpsUrl(it.url)) noUrl = true;
      else if (it.action === 'copyText' && !it.text) noCopyText = true;
    }
  }
  const out: string[] = [];
  if (danglingJump) out.push('Ada elemen yang menuju bagian yang sudah dihapus');
  if (noPhone) out.push('Ada tautan WhatsApp tanpa nomor');
  if (noUrl) out.push('Ada tautan tanpa alamat');
  if (noCopyText) out.push('Ada tombol salin tanpa teks');
  return out;
}
