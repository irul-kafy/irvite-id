import { isSafeHttpsUrl, isValidWhatsappPhone } from './interaction-rules';
import type { TemplateConfigV1 } from './template-studio-model';

type StudioBlock = NonNullable<TemplateConfigV1['blocks']>[number];

/**
 * What a guest can ever see (Fase D2), as a fixpoint from the blocks they start in. A block is reachable
 * when it is a start block or a showable element of a reachable block opens it (`openPopup`). An element
 * is rendered when neither it nor its block is layer-hidden; it is showable when it is rendered, sits in a
 * reachable block and is either visible at load or a showable toggle trigger lists it. A startHidden
 * element that only other never-shown elements list (a cycle, or itself) is therefore never showable.
 * `toggled` holds every element id some showable trigger lists, wherever that element lives.
 */
export function guestReachability(
  blocks: StudioBlock[],
  startBlockIds: Iterable<string>,
): { reachable: Set<string>; showable: Set<string>; toggled: Set<string> } {
  const popupIds = new Set(blocks.filter((b) => b.kind === 'popup' && !b.hidden).map((b) => b.id));
  const reachable = new Set(startBlockIds);
  const showable = new Set<string>();
  const toggled = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const block of blocks) {
      if (block.hidden || !reachable.has(block.id)) continue;
      for (const e of block.elements) {
        if (e.hidden || showable.has(e.id)) continue;
        if (e.startHidden && !toggled.has(e.id)) continue;
        showable.add(e.id);
        grew = true;
        const it = e.interaction;
        if (it?.action === 'openPopup' && it.popupBlockId && popupIds.has(it.popupBlockId)) {
          reachable.add(it.popupBlockId);
        } else if (it?.action === 'toggleElements') {
          for (const id of it.targetIds ?? []) toggled.add(id);
        }
      }
    }
  }
  return { reachable, showable, toggled };
}

/** A jump opens the cover first when it is closed (runInteraction), so it counts as an opener when it has a target. Twin of web-invitation `cover-opener.ts`. */
function opensCover(it: { action: string; blockId?: string }): boolean {
  return it.action === 'openInvitation' || (it.action === 'jumpToBlock' && !!it.blockId);
}

/**
 * True when the cover block has a visible element that opens the invitation. Revision 2 (Fase D1):
 * an `openInvitation` interaction, which wins when present, or a legacy `open-cover` button.
 * Revision 1 never runs interactions, so only the legacy button counts there.
 * Revision 2 (Fase D2): a `startHidden` opener only counts when a trigger the guest can press before
 * opening (on the cover or in a popup opened from it) shows it.
 */
export function hasOpenCoverButton(config: TemplateConfigV1): boolean {
  const cover = config.blocks?.find((b) => b.kind === 'cover');
  if (!cover) return false;
  const interactionsRun = config.renderRevision === 2;
  const showable = interactionsRun ? guestReachability(config.blocks ?? [], [cover.id]).showable : undefined;
  return cover.elements.some((e) => {
    if (e.hidden) return false;
    if (showable && e.startHidden && !showable.has(e.id)) return false;
    if (interactionsRun && e.interaction) return opensCover(e.interaction);
    return e.kind === 'button' && e.buttonAction === 'open-cover';
  });
}

/**
 * Checklist row "Tombol Buka Undangan". Revision 2 (Fase E4) may leave the cover without an opener
 * because the guest page then shows a default button, so that case is info, not a missing item.
 * Revision 1 and legacy configs keep the requirement.
 */
export function openButtonCheck(config: TemplateConfigV1): { done: boolean; subtitle: string } {
  if (hasOpenCoverButton(config)) return { done: true, subtitle: 'Tombol buka undangan sudah ada' };
  if (config.layoutMode === 'blocks' && config.renderRevision === 2) {
    return { done: true, subtitle: 'Tidak ada tombol buka di sampul, memakai tombol bawaan' };
  }
  return { done: false, subtitle: 'Belum ada tombol untuk membuka undangan. Tamu tidak bisa masuk dari sampul.' };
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
 * a jump to a deleted block, a jump to a popup, a WhatsApp action without a usable number, a link
 * without an address.
 */
export function interactionWarnings(config: TemplateConfigV1): string[] {
  const blocks = config.blocks ?? [];
  // Popups are not in the page flow, so a jump to one goes nowhere (Fase D2).
  const blockIds = new Set(blocks.filter((b) => b.kind !== 'popup').map((b) => b.id));
  const popupIds = new Set(blocks.filter((b) => b.kind === 'popup').map((b) => b.id));
  let danglingJump = false;
  let jumpToPopup = false;
  let noPhone = false;
  let noUrl = false;
  let noCopyText = false;
  for (const block of blocks) {
    for (const e of block.elements) {
      // Hidden elements intentionally keep warning: they can be shown again later.
      const it = e.interaction;
      if (!it) continue;
      if (it.action === 'jumpToBlock' && it.blockId && popupIds.has(it.blockId)) jumpToPopup = true;
      else if (it.action === 'jumpToBlock' && (!it.blockId || !blockIds.has(it.blockId))) danglingJump = true;
      else if (it.action === 'whatsapp' && !isValidWhatsappPhone(it.phone)) noPhone = true;
      else if (it.action === 'openLink' && !isSafeHttpsUrl(it.url)) noUrl = true;
      else if (it.action === 'copyText' && !it.text) noCopyText = true;
    }
  }
  const out: string[] = [];
  if (danglingJump) out.push('Ada elemen yang menuju bagian yang sudah dihapus');
  if (jumpToPopup) out.push('Ada elemen yang menuju popup, bukan bagian halaman');
  if (noPhone) out.push('Ada tautan WhatsApp tanpa nomor');
  if (noUrl) out.push('Ada tautan tanpa alamat');
  if (noCopyText) out.push('Ada tombol salin tanpa teks');
  return out;
}

/**
 * Non-blocking readiness warnings for popups and show/hide (Fase D2). Layer-hidden elements and every
 * element of a hidden block are never rendered, so they neither open a popup, nor count as a toggle
 * target, nor as a trigger. A popup is reachable when a rendered element in a visible flow block opens
 * it, or a rendered element inside another reachable popup does; only reachable popups count as places
 * where an opener or a toggle trigger can be pressed, and a startHidden opener or trigger only counts
 * once something showable shows it (see `guestReachability`).
 * - a popup that cannot be reached;
 * - a toggle action whose targets are empty or missing (one line per element, by name);
 * - a startHidden element that no other reachable element shows (one line);
 * - an openPopup action pointing at a popup that no longer exists (one line).
 */
export function popupWarnings(config: TemplateConfigV1): string[] {
  const blocks = config.blocks ?? [];
  const popupIds = new Set(blocks.filter((b) => b.kind === 'popup' && !b.hidden).map((b) => b.id));
  const renderedIds = new Set<string>();
  for (const block of blocks) {
    if (block.hidden) continue;
    for (const e of block.elements) if (!e.hidden) renderedIds.add(e.id);
  }

  // Reachability (M-4): flow blocks are reachable when visible; popups and startHidden elements only
  // once something the guest can actually see and press opens or shows them.
  const { reachable, toggled } = guestReachability(
    blocks,
    blocks.filter((b) => b.kind !== 'popup' && !b.hidden).map((b) => b.id),
  );

  const missingTargets: string[] = [];
  let danglingPopup = false;
  let hiddenPopup = false;
  const existingPopupIds = new Set(blocks.filter((b) => b.kind === 'popup').map((b) => b.id));
  for (const block of blocks) {
    if (block.hidden) continue;
    for (const e of block.elements) {
      if (e.hidden) continue;
      const it = e.interaction;
      if (!it) continue;
      if (it.action === 'openPopup') {
        if (it.popupBlockId && !popupIds.has(it.popupBlockId)) {
          if (existingPopupIds.has(it.popupBlockId)) hiddenPopup = true;
          else danglingPopup = true;
        }
      } else if (it.action === 'toggleElements') {
        const targets = it.targetIds ?? [];
        if (targets.length === 0 || targets.some((id) => !renderedIds.has(id))) {
          missingTargets.push(`Target tampil/sembunyi tidak ditemukan pada "${e.label?.trim() || 'Elemen'}"`);
        }
      }
    }
  }

  const out: string[] = [];
  for (const block of blocks) {
    if (block.kind === 'popup' && popupIds.has(block.id) && !reachable.has(block.id)) {
      out.push(`Popup "${block.label?.trim() || 'Popup'}" belum punya pembuka`);
    }
  }
  out.push(...missingTargets);
  const orphan = blocks.some(
    (b) => !b.hidden && b.elements.some((e) => !e.hidden && e.startHidden && !toggled.has(e.id)),
  );
  if (orphan) out.push('Elemen awal tersembunyi tanpa pemicu');
  if (danglingPopup) out.push('Ada elemen yang membuka popup yang sudah dihapus');
  if (hiddenPopup) out.push('Ada elemen yang membuka popup yang disembunyikan');
  return out;
}

/**
 * Detail Acara can be deleted or hidden on revision 2 (Fase E3), so tell the owner when guests will
 * see no event details. Warning only: never blocks saving or publishing. Legacy configs have none.
 */
export function eventDetailsWarnings(config: TemplateConfigV1): string[] {
  if (!config.blocks) return [];
  let exists = false;
  for (const block of config.blocks) {
    for (const e of block.elements) {
      if (e.kind !== 'widget' || e.widgetKey !== 'eventDetails') continue;
      exists = true;
      if (!e.hidden && !block.hidden) return [];
    }
  }
  return [exists ? 'Detail acara disembunyikan dari tamu' : 'Belum ada detail acara'];
}
