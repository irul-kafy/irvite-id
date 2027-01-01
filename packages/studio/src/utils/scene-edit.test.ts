import test from 'node:test';
import assert from 'node:assert/strict';
import { addHold, distanceStep, passFromStep, patchElementScene, patchHold } from './scene-edit';
import { SCENE_LIMITS, cameraGap } from './scene';

test('the distance slider covers everything from right in front of the camera to the far background', () => {
  assert.equal(passFromStep(0, 0), 1);
  assert.equal(passFromStep(0, 100), SCENE_LIMITS.passMax);
  assert.equal(passFromStep(60, 100), SCENE_LIMITS.passMax);
  for (const at of [0, 46, 99]) {
    let last = at;
    for (let step = 0; step <= 100; step += 5) {
      const pass = passFromStep(at, step);
      assert.ok(pass > at && pass >= last && pass <= SCENE_LIMITS.passMax, `at ${at} step ${step}: ${pass}`);
      last = pass;
      assert.equal(passFromStep(at, distanceStep(at, pass)), pass, `the slider shows the stored value (${at}, ${pass})`);
    }
  }
});

test('patchElementScene keeps the distance when the layout point moves', () => {
  assert.deepEqual(patchElementScene({ at: 0, passAt: 40 }, { at: 50 }), { at: 50, passAt: 90 });
  assert.deepEqual(patchElementScene({ at: 0, passAt: 980 }, { at: 50 }), { at: 50, passAt: SCENE_LIMITS.passMax });
  // A move and an explicit distance together: the explicit one wins.
  assert.deepEqual(patchElementScene({ at: 0, passAt: 40 }, { at: 50, passAt: 60 }), { at: 50, passAt: 60 });
  const holds = [{ from: 50, to: 70 }];
  const moved = patchElementScene({ at: 0, passAt: 10 }, { at: 52 }, holds);
  assert.ok(cameraGap(moved!.at, moved!.passAt!, holds) >= SCENE_LIMITS.minGap);
});

test('patchElementScene keeps appear before disappear, whichever one is dragged', () => {
  assert.deepEqual(patchElementScene({ at: 0, from: 20, to: 40 }, { from: 60 }), { at: 0, from: 60, to: 61 });
  assert.deepEqual(patchElementScene({ at: 0, from: 20, to: 40 }, { to: 10 }), { at: 0, from: 9, to: 10 });
  assert.deepEqual(patchElementScene({ at: 0, from: 20, to: 40 }, { to: 0 }), { at: 0, to: 1 });
  // 0 and 100 mean "from the start" and "never".
  assert.deepEqual(patchElementScene({ at: 5, passAt: 30, from: 20, to: 40 }, { from: 0, to: 100 }), { at: 5, passAt: 30 });
});

test('patchElementScene moves the door times without ever closing the range', () => {
  const door = { at: 0, open: { side: 'left' as const, from: 20, to: 40 } };
  assert.deepEqual(patchElementScene(door, { open: { side: 'left', from: 60, to: 40 } })?.open, { side: 'left', from: 60, to: 61 });
  assert.deepEqual(patchElementScene(door, { open: { side: 'left', from: 20, to: 5 } })?.open, { side: 'left', from: 4, to: 5 });
  assert.deepEqual(patchElementScene(door, { open: { side: 'left', from: 100, to: 40 } })?.open, { side: 'left', from: 99, to: 100 });
});

test('a layer stuck to the screen for the whole journey needs no scene settings', () => {
  assert.equal(patchElementScene({ at: 30, passAt: 60 }, { passAt: undefined }), undefined);
  assert.deepEqual(patchElementScene({ at: 30, passAt: 60, from: 10 }, { passAt: undefined }), { at: 30, from: 10 });
  assert.equal(patchElementScene({ at: 0, open: { side: 'up', from: 1, to: 2 } }, { open: undefined }), undefined);
});

test('addHold puts a stop where the timeline stands, or in the nearest free room', () => {
  assert.deepEqual(addHold([], 46), [{ from: 46, to: 54 }]);
  assert.deepEqual(addHold([], 98), [{ from: 92, to: 100 }]);
  assert.deepEqual(addHold([{ from: 40, to: 60 }], 46), [{ from: 32, to: 40 }, { from: 40, to: 60 }]);
  assert.deepEqual(addHold([{ from: 0, to: 98 }], 46), null);
  const six = Array.from({ length: SCENE_LIMITS.maxHolds }, (_, i) => ({ from: i * 10, to: i * 10 + 2 }));
  assert.equal(addHold(six, 90), null);
});

test('patchHold keeps stops apart and in order', () => {
  const holds = [{ from: 10, to: 20 }, { from: 40, to: 50 }, { from: 70, to: 80 }];
  assert.deepEqual(patchHold(holds, 1, { from: 5 })[1], { from: 20, to: 50 });
  assert.deepEqual(patchHold(holds, 1, { to: 90 })[1], { from: 40, to: 70 });
  assert.deepEqual(patchHold(holds, 1, { from: 60 })[1], { from: 49, to: 50 });
  assert.deepEqual(patchHold(holds, 1, { to: 30 })[1], { from: 40, to: 41 });
  assert.deepEqual(patchHold(holds, 2, { to: 100 })[2], { from: 70, to: 100 });
});
