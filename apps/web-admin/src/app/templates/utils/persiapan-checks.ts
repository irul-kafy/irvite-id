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
  // Popups are not in the page flow, so a jump to one goes nowhere (Fase D2).
  const blockIds = new Set(blocks.filter((b) => b.kind !== 'popup').map((b) => b.id));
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

/**
 * Non-blocking readiness warnings for popups and show/hide (Fase D2). Layer-hidden elements are never
 * rendered, so they neither open a popup, nor count as a toggle target, nor as a trigger.
 * - a popup that no visible element outside it opens;
 * - a toggle action whose targets are empty or missing (one line per element, by name);
 * - a startHidden element that no other visible element shows (one line);
 * - an openPopup action pointing at a popup that no longer exists (one line).
 */
export function popupWarnings(config: TemplateConfigV1): string[] {
  const blocks = config.blocks ?? [];
  const popupIds = new Set(blocks.filter((b) => b.kind === 'popup' && !b.hidden).map((b) => b.id));
  const renderedIds = new Set<string>();
  for (const block of blocks) for (const e of block.elements) if (!e.hidden) renderedIds.add(e.id);

  const opened = new Set<string>();
  const shown = new Set<string>();
  const missingTargets: string[] = [];
  let danglingPopup = false;
  for (const block of blocks) {
    for (const e of block.elements) {
      const it = e.interaction;
      if (!it) continue;
      if (it.action === 'openPopup') {
        if (!it.popupBlockId) continue;
        if (!popupIds.has(it.popupBlockId)) danglingPopup = true;
        else if (!e.hidden && it.popupBlockId !== block.id) opened.add(it.popupBlockId);
      } else if (it.action === 'toggleElements') {
        const targets = it.targetIds ?? [];
        if (targets.length === 0 || targets.some((id) => !renderedIds.has(id))) {
          missingTargets.push(`Target tampil/sembunyi tidak ditemukan pada "${e.label?.trim() || 'Elemen'}"`);
        }
        if (!e.hidden) for (const id of targets) if (id !== e.id) shown.add(id);
      }
    }
  }

  const out: string[] = [];
  for (const block of blocks) {
    if (block.kind === 'popup' && popupIds.has(block.id) && !opened.has(block.id)) {
      out.push(`Popup "${block.label?.trim() || 'Popup'}" belum punya pembuka`);
    }
  }
  out.push(...missingTargets);
  const orphan = blocks.some((b) => b.elements.some((e) => !e.hidden && e.startHidden && !shown.has(e.id)));
  if (orphan) out.push('Elemen awal tersembunyi tanpa pemicu');
  if (danglingPopup) out.push('Ada elemen yang membuka popup yang sudah dihapus');
  return [...new Set(out)];
}
