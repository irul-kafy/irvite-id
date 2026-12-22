import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../../utils/config-normalizer';
import { coverHasOpener } from './cover-opener';

type Raw = Record<string, unknown>;

const el = (id: string, extra: Raw = {}): Raw => ({
  id,
  kind: 'button',
  label: id,
  scope: 'page',
  positionMode: 'free',
  x: 20,
  y: 40,
  width: 120,
  zIndex: 1,
  opacity: 1,
  text: 'Buka',
  buttonAction: 'open-cover',
  ...extra,
});

const none: Raw = { buttonAction: 'none' };

function blocksWith(coverElements: Raw[], extraBlocks: Raw[] = [], revision: 1 | 2 = 2) {
  const cover = { id: 'cv', kind: 'cover', label: 'Sampul', height: { mode: 'screen' }, elements: coverElements };
  return normalizeConfig({
    version: 1,
    layoutMode: 'blocks',
    renderRevision: revision,
    blocks: [cover, ...extraBlocks],
  }).blocks!;
}

const page = (elements: Raw[]): Raw => ({ id: 'pg', kind: 'custom', label: 'Bagian', height: { mode: 'auto' }, elements });
const popup = (elements: Raw[]): Raw => ({ id: 'pp', kind: 'popup', label: 'Popup', height: { mode: 'auto' }, elements });
const opener = (extra: Raw = {}) => el('op', { ...none, interaction: { action: 'openInvitation' }, startHidden: true, ...extra });
const toggler = (id: string, targetIds: string[], extra: Raw = {}) =>
  el(id, { ...none, interaction: { action: 'toggleElements', targetIds }, ...extra });

test('open-cover button counts on rev 1 and rev 2', () => {
  assert.equal(coverHasOpener(blocksWith([el('b')], [], 1), 1), true);
  assert.equal(coverHasOpener(blocksWith([el('b')], [], 2), 2), true);
});

test('empty cover has no opener', () => {
  assert.equal(coverHasOpener(blocksWith([], [], 1), 1), false);
  assert.equal(coverHasOpener(blocksWith([], [], 2), 2), false);
});

test('no cover block has no opener', () => {
  assert.equal(coverHasOpener([], 2), false);
  const blocks = normalizeConfig({ version: 1, layoutMode: 'blocks', renderRevision: 2, blocks: [page([el('b')])] }).blocks!;
  assert.equal(coverHasOpener(blocks, 2), false);
});

test('rev 2 openInvitation interaction counts on a button and on a text element', () => {
  const open = { interaction: { action: 'openInvitation' } };
  assert.equal(coverHasOpener(blocksWith([el('b', { ...none, ...open })]), 2), true);
  assert.equal(coverHasOpener(blocksWith([el('t', { kind: 'text', buttonAction: undefined, ...open })]), 2), true);
  assert.equal(coverHasOpener(blocksWith([el('b', { ...none, ...open })], [], 1), 1), false);
  assert.equal(coverHasOpener(blocksWith([el('t', { kind: 'text', buttonAction: undefined, ...open })], [], 1), 1), false);
});

test('hidden or overridden opener does not count', () => {
  assert.equal(coverHasOpener(blocksWith([el('b', { hidden: true })]), 2), false);
  const overridden = el('b', { interaction: { action: 'maps', query: 'Gedung' } });
  assert.equal(coverHasOpener(blocksWith([overridden]), 2), false);
  assert.equal(coverHasOpener(blocksWith([overridden], [], 1), 1), true);
});

test('startHidden opener needs a reachable trigger', () => {
  assert.equal(coverHasOpener(blocksWith([opener()]), 2), false);
  assert.equal(coverHasOpener(blocksWith([opener(), toggler('tg', ['op'])]), 2), true);
  assert.equal(coverHasOpener(blocksWith([opener(), toggler('tg', ['op'], { startHidden: true })]), 2), false);
  assert.equal(coverHasOpener(blocksWith([opener(), toggler('tg', ['op'], { hidden: true })]), 2), false);
  assert.equal(coverHasOpener(blocksWith([opener()], [page([toggler('tg', ['op'])])]), 2), false);
  const viaPopup = blocksWith(
    [opener(), el('po', { ...none, interaction: { action: 'openPopup', popupBlockId: 'pp' } })],
    [popup([toggler('tg', ['op'])])],
  );
  assert.equal(coverHasOpener(viaPopup, 2), true);
});

test('opener inside a popup does not count', () => {
  const blocks = blocksWith(
    [el('po', { ...none, interaction: { action: 'openPopup', popupBlockId: 'pp' } })],
    [popup([el('in', { ...none, interaction: { action: 'openInvitation' } })])],
  );
  assert.equal(coverHasOpener(blocks, 2), false);
});

test('rev 2 jumpToBlock on the cover opens it, so it counts (rev 1 and no target do not)', () => {
  const jump = { interaction: { action: 'jumpToBlock', blockId: 'ev' } };
  assert.equal(coverHasOpener(blocksWith([el('j', { ...none, ...jump })]), 2), true);
  assert.equal(coverHasOpener(blocksWith([el('j', { ...none, ...jump })], [], 1), 1), false);
  assert.equal(coverHasOpener(blocksWith([el('j', { ...none, interaction: { action: 'jumpToBlock' } })]), 2), false);
  assert.equal(coverHasOpener(blocksWith([el('j', { ...none, ...jump, hidden: true })]), 2), false);
});
