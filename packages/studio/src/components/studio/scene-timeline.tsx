'use client';

import React, { useState } from 'react';
import type { StudioBlock } from '../../utils/studio-blocks';
import type { CanvasElement } from '../../utils/template-studio-model';
import { editPoint } from '../../utils/scene';

export interface ScenePosition {
  key: string;
  at: number;
}

/**
 * Where the timeline stands after the selection or the element's own times changed: on the spot where the
 * element looks as laid out. Anything else (dragging it, its distance) leaves the timeline alone.
 */
export function followScenePoint(prev: ScenePosition, block: StudioBlock | null, element: CanvasElement | null): ScenePosition {
  const s = element?.scene;
  const blockKey = block?.scene ? block.id : '';
  const key = `${blockKey}|${element?.id ?? ''}|${s?.at ?? ''}|${s?.from ?? ''}|${s?.to ?? ''}`;
  if (key === prev.key) return prev;
  const start = prev.key.startsWith(`${blockKey}|`) ? prev.at : 0;
  return { key, at: blockKey && element ? editPoint(s, start) : blockKey ? start : 0 };
}

/** Journey position the canvas shows for the selected scene block. */
export function useSceneTimeline(block: StudioBlock | null, element: CanvasElement | null) {
  const [position, setPosition] = useState<ScenePosition>({ key: '', at: 0 });
  const current = followScenePoint(position, block, element);
  if (current !== position) setPosition(current);
  return { at: current.at, setAt: (at: number) => setPosition((p) => ({ ...p, at })) };
}

interface SceneTimelineProps {
  block: StudioBlock;
  element: CanvasElement | null;
  at: number;
  onChange: (at: number) => void;
}

/** Slider under the canvas: 0 = the scene starts, 100 = the guest scrolls on to the next part. */
export function SceneTimeline({ block, element, at, onChange }: SceneTimelineProps) {
  const layoutPoint = element?.scene?.passAt !== undefined ? element.scene.at : null;
  return (
    <div className="sx-scenebar">
      <span className="sx-scenebar__name">Perjalanan</span>
      <div className="sx-scenebar__track">
        {(block.scene?.holds ?? []).map((h) => (
          <i key={h.from} className="sx-scenebar__hold" style={{ left: `${h.from}%`, width: `${h.to - h.from}%` }} title="Kamera berhenti" />
        ))}
        <input
          type="range"
          className="sx-range"
          aria-label="Posisi perjalanan"
          min={0}
          max={100}
          step={0.5}
          value={at}
          style={{ '--sx-fill': `${at}%` } as React.CSSProperties}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {layoutPoint !== null && (
          <button
            type="button"
            className="sx-scenebar__mark"
            style={{ left: `${layoutPoint}%` }}
            title={`"${element?.label}" pas di layar di ${Math.round(layoutPoint)}%`}
            aria-label={`Ke titik "${element?.label}" pas di layar`}
            onClick={() => onChange(layoutPoint)}
          />
        )}
      </div>
      <output className="sx-scenebar__value">{Math.round(at)}%</output>
    </div>
  );
}
