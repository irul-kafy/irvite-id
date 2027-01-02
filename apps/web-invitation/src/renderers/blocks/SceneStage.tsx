'use client';

import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createCamera,
  layerState,
  layerTransform,
  reducedStops,
  type BlockScene,
  type Camera,
  type ElementScene,
} from 'studio/utils/scene-math';
import type { NormalizedBlockElement } from '../../utils/config-normalizer';
import { PageFrameContext, placeInFrame } from './page-frame';
import { createPressHold, createTiltSource, nearestStop, sceneProgress, smoothTowards, type PressHold, type Tilt } from './scene-motion';
import './scene.css';

/** Sideways travel (design px) of a near layer at full tilt. */
const TILT_SHIFT_PX = 14;
const DOOR_ANGLE = 84;
const DOOR_PERSPECTIVE_PX = 800;
/** Frames without `will-change` after the camera stops: enough for the browser to redraw sharply. */
const CRISP_FRAMES = 4;
const NO_TILT: Tilt = { x: 0, y: 0 };

/** Live scenes: whether the guest has seen this layer yet. Null outside a live scene. */
export const SceneSeenContext = createContext<boolean | null>(null);

interface Geometry {
  width: number;
  height: number;
  scale: number;
  horizonPct: number;
  tilt: number;
}

interface LayerEntry {
  node: HTMLElement;
  scene: ElementScene | undefined;
  onSeen(): void;
}

interface StageValue {
  cam: Camera;
  geometry: Geometry;
  /** Position the layers are rendered at; live stages move on from here outside React. */
  at: number;
  live: boolean;
  register(entry: LayerEntry): () => void;
}

const StageContext = createContext<StageValue | null>(null);

interface LayerLook {
  transform: string;
  opacity: number;
  visible: boolean;
  k: string;
  door: string;
}

const px = (v: number): string => `${Number(v.toFixed(2))}px`;

function layerLook(scene: ElementScene | undefined, cam: Camera, at: number, g: Geometry, tilt: Tilt): LayerLook {
  const state = layerState(scene, cam, at);
  let transform = '';
  let k = 1;
  if (scene?.passAt !== undefined) {
    const shift = ((TILT_SHIFT_PX * g.tilt) / 100) * state.near * g.scale;
    const t = layerTransform({ ...g, k: state.scale, shiftX: -tilt.x * shift, shiftY: -tilt.y * shift * 0.5 });
    k = t.k;
    transform = `translate(${px(t.x)}, ${px(t.y)}) scale(${Number(t.k.toFixed(5))})`;
  }
  let door = '';
  if (scene?.open) {
    const angle = Number((DOOR_ANGLE * state.open * (scene.open.side === 'left' ? 1 : -1)).toFixed(2));
    door = `perspective(${DOOR_PERSPECTIVE_PX}px) rotate${scene.open.side === 'up' ? 'X' : 'Y'}(${angle}deg)`;
  }
  return { transform, opacity: Number(state.opacity.toFixed(3)), visible: state.visible, k: String(Number(k.toFixed(5))), door };
}

function paintLayer(node: HTMLElement, look: LayerLook): void {
  node.style.visibility = look.visible ? '' : 'hidden';
  if (!look.visible) return;
  node.style.transform = look.transform;
  node.style.opacity = look.opacity < 1 ? String(look.opacity) : '';
  node.setAttribute('data-scene-k', look.k);
  node.toggleAttribute('data-faded', look.opacity < 0.5);
  if (look.door) {
    const door = node.querySelector<HTMLElement>('.gt-scene-door');
    if (door) door.style.transform = look.door;
  }
}

export interface SceneStageProps {
  scene: BlockScene;
  elements: readonly NormalizedBlockElement[];
  widthPx: number;
  /** One screen. */
  heightPx: number;
  scale: number;
  /** Scroll length of the journey. */
  lengthPx: number;
  /** Guests and Coba: scrolling drives the camera. Otherwise the stage stands still at `editAt`. */
  live: boolean;
  editAt: number;
  isOpened: boolean;
  children: React.ReactNode;
}

export function SceneStage({ scene, elements, widthPx, heightPx, scale, lengthPx, live, editAt, isOpened, children }: SceneStageProps) {
  const pageFrame = useContext(PageFrameContext);
  const stageRef = useRef<HTMLDivElement>(null);
  const layers = useRef(new Set<LayerEntry>());
  const seenLayers = useRef(new WeakSet<HTMLElement>());
  const position = useRef(0);
  const tiltNow = useRef<Tilt>(NO_TILT);
  const inView = useRef(false);
  const cam = useMemo(() => createCamera(scene.holds), [scene.holds]);
  const stops = useMemo(() => reducedStops(scene, elements), [scene, elements]);
  const geometry = useMemo<Geometry>(
    () => ({ width: widthPx, height: heightPx, scale, horizonPct: scene.horizonPct, tilt: scene.tilt }),
    [widthPx, heightPx, scale, scene.horizonPct, scene.tilt],
  );
  const register = useCallback((entry: LayerEntry) => {
    layers.current.add(entry);
    return () => {
      layers.current.delete(entry);
    };
  }, []);
  const [heldAt, setHeldAt] = useState<number | null>(null);
  const hold = useRef<PressHold | null>(null);
  useEffect(() => () => hold.current?.stop(), []);
  const shownAt = live ? 0 : (heldAt ?? editAt);
  const value = useMemo<StageValue>(
    () => ({ cam, geometry, at: shownAt, live, register }),
    [cam, geometry, live, shownAt, register],
  );

  const paint = useCallback(() => {
    for (const entry of layers.current) {
      const look = layerLook(entry.scene, cam, position.current, geometry, tiltNow.current);
      paintLayer(entry.node, look);
      if (isOpened && inView.current && look.opacity > 0.05 && !seenLayers.current.has(entry.node)) {
        seenLayers.current.add(entry.node);
        entry.onSeen();
      }
    }
  }, [cam, geometry, isOpened]);

  // React just wrote the layers at the start of the journey: put them back where the guest is.
  useLayoutEffect(() => {
    if (live) paint();
  });

  useEffect(() => {
    const stage = stageRef.current;
    const section = stage?.parentElement;
    if (!live || !stage || !section) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const tilt = !reduced && geometry.tilt > 0 ? createTiltSource(window) : null;
    let frame = 0;
    let last = 0;
    let started = false;
    let stillFrames = 0;

    const draw = (now: number) => {
      frame = 0;
      const dt = last ? Math.min(100, now - last) : 0;
      last = now;
      const scrolled = sceneProgress(placeInFrame(section.getBoundingClientRect(), pageFrame).top, lengthPx);
      const goal = reduced ? nearestStop(stops, scrolled) : scrolled;
      const before = position.current;
      position.current = started && !reduced ? smoothTowards(before, goal, dt) : goal;
      if (reduced && started && goal !== before) {
        stage.querySelector('.gt-block__free')?.animate?.([{ opacity: 0.1 }, { opacity: 1 }], { duration: 260 });
      }
      started = inView.current;
      if (tilt) {
        const want = tilt.read(now);
        tiltNow.current = {
          x: smoothTowards(tiltNow.current.x, want.x, dt),
          y: smoothTowards(tiltNow.current.y, want.y, dt),
        };
      }
      paint();
      const moving = position.current !== goal;
      stillFrames = moving ? 0 : stillFrames + 1;
      stage.toggleAttribute('data-crisp', !moving && (!tilt || stillFrames <= CRISP_FRAMES));
      if (inView.current && !document.hidden && (moving || tilt)) frame = requestAnimationFrame(draw);
      else last = 0;
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const onScroll = () => {
      if (inView.current) wake();
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'undefined') {
      inView.current = true;
      wake();
    } else {
      observer = new IntersectionObserver((entries) => {
        inView.current = entries.at(-1)?.isIntersecting ?? false;
        wake();
      });
      observer.observe(section);
    }
    // Capture: in the demo the page scrolls inside a phone frame, and that event never reaches the window otherwise.
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      tilt?.stop();
      window.removeEventListener('scroll', onScroll, { capture: true });
      document.removeEventListener('visibilitychange', onScroll);
    };
  }, [live, lengthPx, geometry.tilt, stops, paint, pageFrame]);

  return (
    <div
      ref={stageRef}
      className={`gt-scene${live ? ' gt-scene--live' : ''}`}
      style={{ height: `${heightPx}px` }}
      onPointerDownCapture={live ? undefined : () => (hold.current ??= createPressHold(window, setHeldAt)).press(editAt)}
    >
      <StageContext.Provider value={value}>{children}</StageContext.Provider>
    </div>
  );
}

/** Kinds a guest can press without an interaction of their own. */
const PRESSABLE_KINDS: readonly NormalizedBlockElement['kind'][] = ['button', 'widget', 'video', 'musicToggle', 'navMenu'];

/** Moves one free element through the scene. */
export function SceneLayer({ element, children }: { element: NormalizedBlockElement; children: React.ReactNode }) {
  const stage = useContext(StageContext);
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const register = stage?.register;
  const scene = element.scene;
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !register) return;
    return register({ node, scene, onSeen: () => setSeen(true) });
  }, [register, scene]);
  if (!stage) return <>{children}</>;

  const look = layerLook(scene, stage.cam, stage.at, stage.geometry, NO_TILT);
  const passive = !element.interaction && !PRESSABLE_KINDS.includes(element.kind);
  return (
    <div
      ref={ref}
      className="gt-scene-layer"
      data-scene-k={look.k}
      data-passive={passive ? '' : undefined}
      style={{
        zIndex: element.zIndex,
        transform: look.transform || undefined,
        opacity: look.opacity < 1 ? look.opacity : undefined,
        visibility: look.visible ? undefined : 'hidden',
      }}
    >
      <SceneSeenContext.Provider value={stage.live ? seen : null}>{children}</SceneSeenContext.Provider>
    </div>
  );
}

/** Hinge around an element's content; turns while the camera stands in front of it. */
export function SceneDoor({ scene, children }: { scene: ElementScene | undefined; children: React.ReactNode }) {
  const stage = useContext(StageContext);
  if (!stage || !scene?.open) return <>{children}</>;
  const { door } = layerLook(scene, stage.cam, stage.at, stage.geometry, NO_TILT);
  return (
    <div className={`gt-scene-door gt-scene-door--${scene.open.side}`} style={{ transform: door }}>
      {children}
    </div>
  );
}
