import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMusicController, needsEarlyAudio, runMusicMode, shouldAutoplayMusic, type MusicPlayResult } from './use-background-music';
import { normalizeConfig } from '../../utils/config-normalizer';

/** An audio whose play() stays pending until the test settles it; like the browser it is not paused meanwhile. */
function fakeAudio() {
  const pending: Array<{ resolve(): void; reject(e: unknown): void }> = [];
  const audio = {
    paused: true,
    play() {
      audio.paused = false;
      return new Promise<void>((resolve, reject) => {
        pending.push({
          resolve,
          reject: (e) => {
            audio.paused = true;
            reject(e);
          },
        });
      });
    },
    pause() {
      audio.paused = true;
    },
  };
  return { audio, pending };
}

function setup() {
  const { audio, pending } = fakeAudio();
  const states: boolean[] = [];
  let mounted: typeof audio | null = audio;
  const music = createMusicController(() => mounted, (p) => states.push(p));
  return { audio, pending, states, music, unmount: () => (mounted = null) };
}

const abort = Object.assign(new Error('interrupted'), { name: 'AbortError' });
const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });

describe('createMusicController', () => {
  it('play then pause before it resolves: stale, playing stays false', async () => {
    const { music, pending, states } = setup();
    const result = music.play();
    music.pause();
    pending[0].resolve();
    assert.equal(await result, 'stale');
    assert.ok(!states.includes(true));
    assert.equal(music.isPlaying(), false);
  });

  it('two quick plays: only the latest reports playing', async () => {
    const { music, pending, states } = setup();
    const first = music.play();
    const second = music.play();
    pending[0].resolve();
    pending[1].resolve();
    assert.deepEqual(await Promise.all([first, second]), ['stale', 'playing']);
    assert.deepEqual(states, [true]);
  });

  it('a rejected current request fails; an older one or an AbortError is stale', async () => {
    const a = setup();
    const current = a.music.play();
    a.pending[0].reject(denied);
    assert.equal(await current, 'failed');
    assert.ok(!a.states.includes(true));

    const b = setup();
    const older = b.music.play();
    const newer = b.music.play();
    b.pending[0].reject(denied);
    b.pending[1].resolve();
    assert.deepEqual(await Promise.all([older, newer]), ['stale', 'playing']);

    const c = setup();
    const aborted = c.music.play();
    c.pending[0].reject(abort);
    assert.equal(await aborted, 'stale');
  });

  it('counts as playing while a play is pending, so a starting video still pauses it', () => {
    const { music } = setup();
    assert.equal(music.isPlaying(), false);
    void music.play();
    assert.equal(music.isPlaying(), true);
  });

  it('calls audio.play() synchronously, inside the guest gesture', () => {
    const { music, pending } = setup();
    void music.play();
    assert.equal(pending.length, 1);
  });

  it('no audio: play gives none and nothing throws', async () => {
    const music = createMusicController(() => null, () => undefined);
    assert.equal(await music.play(), 'none');
    assert.doesNotThrow(() => music.pause());
    assert.equal(music.isPlaying(), false);
  });

  it('reset during a pending play: stale, playing false', async () => {
    const { music, pending, states, unmount } = setup();
    const result = music.play();
    unmount();
    music.reset();
    pending[0].resolve();
    assert.equal(await result, 'stale');
    assert.ok(!states.includes(true));
  });

  it('toggle follows the reported state, as the built-in button does', async () => {
    const { music, pending, states, audio } = setup();
    const on = music.toggle();
    pending[0].resolve();
    assert.equal(await on, 'playing');
    assert.equal(await music.toggle(), 'paused');
    assert.equal(audio.paused, true);
    assert.deepEqual(states, [true, false]);
  });
});

describe('runMusicMode', () => {
  async function run(mode: 'play' | 'pause' | 'toggle', start: 'playing' | 'paused', result: MusicPlayResult = 'playing') {
    const calls: string[] = [];
    await runMusicMode(
      mode,
      {
        isPlaying: () => start === 'playing',
        play: async () => (calls.push('play'), result),
        pause: () => void calls.push('pause'),
        toggle: async () => (calls.push('toggle'), start === 'playing' ? 'paused' : result),
      },
      { onUserChoice: () => calls.push('choice'), toast: (m, tone) => calls.push(`${tone}:${m}`) },
    );
    return calls;
  }

  it('uses the texts of the built-in button', async () => {
    assert.deepEqual(await run('play', 'paused'), ['choice', 'play', 'success:Memutar musik...']);
    assert.deepEqual(await run('pause', 'playing'), ['choice', 'pause', 'success:Musik dijeda']);
    assert.deepEqual(await run('toggle', 'playing'), ['choice', 'toggle', 'success:Musik dijeda']);
    assert.deepEqual(await run('toggle', 'paused', 'failed'), ['choice', 'toggle', 'error:Tidak dapat memutar musik']);
  });

  it('play while playing and pause while paused show nothing', async () => {
    assert.deepEqual(await run('play', 'playing'), ['choice']);
    assert.deepEqual(await run('pause', 'paused'), ['choice']);
  });

  it('a stale or missing request shows nothing', async () => {
    assert.deepEqual(await run('play', 'paused', 'stale'), ['choice', 'play']);
    assert.deepEqual(await run('toggle', 'paused', 'none'), ['choice', 'toggle']);
  });
});

describe('needsEarlyAudio', () => {
  const cfg = (elements: unknown[], extra: Record<string, unknown> = {}) =>
    normalizeConfig({
      version: 1,
      layoutMode: 'blocks',
      renderRevision: 2,
      blocks: [{ id: 'cv', kind: 'cover', elements }],
      ...extra,
    });
  it('is true for autoplay or any music action, else false', () => {
    const text = { id: 't', kind: 'text', text: 'a' };
    assert.equal(needsEarlyAudio(cfg([text])), false);
    assert.equal(needsEarlyAudio(cfg([text], { music: { autoplayOnOpen: true } })), true);
    assert.equal(needsEarlyAudio(cfg([{ ...text, interaction: { action: 'music', musicMode: 'play' } }])), true);
    assert.equal(needsEarlyAudio(normalizeConfig(null)), false);
  });
});

describe('shouldAutoplayMusic', () => {
  const base = { autoplayOnOpen: true, userPaused: false, alreadyPlaying: false };
  it('starts on open when asked for', () => {
    assert.equal(shouldAutoplayMusic(base), true);
  });
  it('stays off when the template did not ask, the guest paused it on the cover, or it already plays', () => {
    assert.equal(shouldAutoplayMusic({ ...base, autoplayOnOpen: false }), false);
    assert.equal(shouldAutoplayMusic({ ...base, userPaused: true }), false);
    assert.equal(shouldAutoplayMusic({ ...base, alreadyPlaying: true }), false);
  });
});
