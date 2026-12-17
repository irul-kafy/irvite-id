import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement, TemplateConfigV1 } from './template-studio-model';
import {
  CLIPBOARD_STORAGE_KEY,
  serializeClipboardElements,
  parseClipboardElements,
  copyElementsToSession,
  readElementsFromSession,
  preparePastedElements,
} from './studio-clipboard';

const mk = (id: string, over: Partial<CanvasElement> = {}): CanvasElement => ({
  id,
  kind: 'text',
  label: id,
  scope: 'page',
  positionMode: 'free',
  x: 40,
  y: 80,
  width: 120,
  heightPx: 40,
  zIndex: 1,
  opacity: 1,
  ...over,
});

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

test('clipboard serialize/parse round-trips elements and rejects malformed JSON safely', () => {
  const els = [mk('e1', { groupId: 'grp_1' }), mk('e2', { groupId: 'grp_1' })];
  const raw = serializeClipboardElements(els);
  const parsed = parseClipboardElements(raw);
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0]!.groupId, 'grp_1');

  assert.deepStrictEqual(parseClipboardElements(null), []);
  assert.deepStrictEqual(parseClipboardElements('not-json'), []);
  assert.deepStrictEqual(parseClipboardElements('{"version":1,"elements":[123]}'), []);
});

test('copyElementsToSession and readElementsFromSession persist across templates in one session', () => {
  const store = memoryStorage();
  const count = copyElementsToSession([mk('a'), mk('b')], store);
  assert.strictEqual(count, 2);
  assert.ok(store.getItem(CLIPBOARD_STORAGE_KEY));

  const read = readElementsFromSession(store);
  assert.deepStrictEqual(
    read.map((e) => e.id),
    ['a', 'b'],
  );
});

test('preparePastedElements remaps ids & groupIds, offsets free elements, skips duplicate widgets', () => {
  const existingConfig = {
    version: 1,
    layoutMode: 'blocks',
    blocks: [
      {
        id: 'blk_1',
        kind: 'custom',
        label: 'Bagian',
        height: { mode: 'auto' },
        elements: [mk('w1', { kind: 'widget', widgetKey: 'rsvp' })],
      },
    ],
  } as unknown as TemplateConfigV1;

  const source = [
    mk('e1', { groupId: 'grp_old', x: 50, y: 60 }),
    mk('e2', { groupId: 'grp_old', x: 100, y: 120 }),
    mk('w_dup', { kind: 'widget', widgetKey: 'rsvp' }),
    mk('w_new', { kind: 'widget', widgetKey: 'countdown', positionMode: 'flow' }),
  ];

  const pasted = preparePastedElements(source, existingConfig, 16);
  // Duplicate rsvp widget skipped -> 3 elements pasted
  assert.strictEqual(pasted.length, 3);
  assert.notStrictEqual(pasted[0]!.id, 'e1');
  assert.notStrictEqual(pasted[1]!.id, 'e2');
  // Group members keep shared groupId, remapped to a fresh id
  assert.ok(pasted[0]!.groupId);
  assert.notStrictEqual(pasted[0]!.groupId, 'grp_old');
  assert.strictEqual(pasted[0]!.groupId, pasted[1]!.groupId);
  // Free elements offset by 16px; flow element not offset
  assert.strictEqual(pasted[0]!.x, 66);
  assert.strictEqual(pasted[0]!.y, 76);
  assert.strictEqual(pasted[2]!.widgetKey, 'countdown');
});
