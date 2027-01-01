'use client';

import React from 'react';
import type { StudioBlock } from '../../utils/studio-blocks';
import type { StudioAction } from '../../utils/studio-reducer';
import type { CanvasElement, TemplateConfigV1 } from '../../utils/template-studio-model';
import {
  SCENE_LIMITS,
  canBeScene,
  canHaveElementScene,
  disableScene,
  enableScene,
  sceneCount,
  type BlockScene,
  type ElementScene,
  type ElementSceneOpen,
} from '../../utils/scene';
import { addHold, distanceStep, passFromStep, patchElementScene, patchHold } from '../../utils/scene-edit';
import { Field, NumberBox, Seg, Slider, Toggle } from './inspector-controls';

const pct = (v: number): string => `${Math.round(v)}%`;

interface BlockSceneFieldsProps {
  block: StudioBlock;
  config: TemplateConfigV1;
  dispatch: (action: StudioAction) => void;
  /** Where the timeline stands: a new stop goes there. */
  at: number;
}

/** "Panggung 3D" in the Gerak tab of a block. */
export function BlockSceneFields({ block, config, dispatch, at }: BlockSceneFieldsProps) {
  if (config.renderRevision !== 2 || !canBeScene(block)) return null;
  const scene = block.scene;
  const full = !scene && sceneCount(config) >= SCENE_LIMITS.maxScenes;
  const patch = (next: Partial<BlockScene>, key?: string) => {
    const merged: BlockScene = { ...scene!, ...next };
    if (!merged.holds?.length) delete merged.holds;
    dispatch({ type: 'updateBlock', blockId: block.id, patch: { scene: merged }, mergeKey: key ? `scene-${key}-${block.id}` : undefined });
  };
  const holds = scene?.holds ?? [];
  const withHold = scene ? addHold(holds, at) : null;
  const newHold = withHold?.find((h) => !holds.includes(h));
  const setScene = (on: boolean) =>
    dispatch({
      type: 'updateConfig',
      recipe: (c) => ({ ...c, blocks: (c.blocks ?? []).map((b) => (b.id !== block.id ? b : on ? enableScene(b) : disableScene(b))) }),
    });
  return (
    <>
      <Toggle label="Panggung 3D" checked={Boolean(scene)} disabled={full} onChange={setScene} />
      {!scene && (
        <div className="sx-hint">
          {full
            ? `Maksimal ${SCENE_LIMITS.maxScenes} Panggung 3D dalam satu desain.`
            : 'Saat tamu menggulir, kamera terbang masuk ke gambar. Lapisan paling belakang otomatis jadi yang paling jauh.'}
        </div>
      )}
      {scene && (
        <>
          <Slider
            label="Panjang perjalanan"
            value={scene.screens}
            min={SCENE_LIMITS.screensMin}
            max={SCENE_LIMITS.screensMax}
            unit=" layar"
            onChange={(screens) => patch({ screens }, 'screens')}
          />
          <Slider
            label="Tinggi garis pandang"
            value={scene.horizonPct}
            min={SCENE_LIMITS.horizonMin}
            max={SCENE_LIMITS.horizonMax}
            format={(v) => `${Math.round(v)}% dari atas`}
            onChange={(horizonPct) => patch({ horizonPct }, 'horizon')}
          />
          <Slider
            label="Gerak saat HP dimiringkan"
            value={scene.tilt}
            min={0}
            max={100}
            format={(v) => (v === 0 ? 'Mati' : pct(v))}
            onChange={(tilt) => patch({ tilt }, 'tilt')}
          />
          {scene.tilt > 0 && (
            <div className="sx-hint">Buat gambar terdekat sedikit lebih lebar dari layar, supaya tepinya tidak terlihat saat bergeser.</div>
          )}
          <Field label="Kamera berhenti">
            {holds.map((hold, i) => (
              <div key={i} className="sx-row sx-hold">
                <NumberBox label="Dari" unit="%" value={hold.from} min={0} max={99} onCommit={(from) => patch({ holds: patchHold(holds, i, { from }) })} />
                <NumberBox label="Sampai" unit="%" value={hold.to} min={1} max={100} onCommit={(to) => patch({ holds: patchHold(holds, i, { to }) })} />
                <button
                  type="button"
                  className="sx-hold__del"
                  aria-label={`Hapus berhenti ${i + 1}`}
                  title="Hapus"
                  onClick={() => patch({ holds: holds.filter((_, n) => n !== i) })}
                >
                  ✕
                </button>
              </div>
            ))}
            <button type="button" className="sx-linkbtn" disabled={!withHold} onClick={() => withHold && patch({ holds: withHold })}>
              {newHold ? `Tambah berhenti di ${pct(newHold.from)}` : 'Tidak ada tempat untuk berhenti lagi'}
            </button>
          </Field>
          <div className="sx-hint">Saat berhenti, kamera diam supaya tulisan sempat dibaca atau pintu sempat terbuka.</div>
        </>
      )}
    </>
  );
}

const DEPTH_MODES: ReadonlyArray<{ id: 'depth' | 'stuck'; label: string }> = [
  { id: 'depth', label: 'Punya kedalaman' },
  { id: 'stuck', label: 'Menempel di layar' },
];

const DOOR_SIDES: ReadonlyArray<{ id: 'none' | ElementSceneOpen['side']; label: string; title?: string }> = [
  { id: 'none', label: 'Tidak' },
  { id: 'left', label: 'Kiri', title: 'Engsel di sisi kiri' },
  { id: 'right', label: 'Kanan', title: 'Engsel di sisi kanan' },
  { id: 'up', label: 'Atas', title: 'Engsel di sisi atas' },
];

interface ElementSceneFieldsProps {
  block: StudioBlock;
  element: CanvasElement;
  at: number;
  onPatch: (patch: Partial<CanvasElement>, mergeKey?: string) => void;
}

/** "Panggung 3D" in the Gerak tab of an element that sits in a scene. */
export function ElementSceneFields({ block, element, at, onPatch }: ElementSceneFieldsProps) {
  if (!block.scene) return null;
  if (!canHaveElementScene(element)) {
    return (
      <div className="sx-hint">
        Elemen ini tampil menempel di layar sepanjang panggung. Supaya punya kedalaman, ubah Posisi dari Ikut alur ke <b>Bebas</b> di tab Atur.
      </div>
    );
  }
  const scene = element.scene;
  const holds = block.scene.holds;
  const point = Math.round(at);
  const patch = (next: Partial<ElementScene>, key?: string) =>
    onPatch({ scene: patchElementScene(scene, next, holds) }, key ? `scene-${key}-${element.id}` : undefined);
  const passAt = scene?.passAt;
  const from = scene?.from ?? 0;
  const to = scene?.to ?? 100;
  const open = scene?.open;
  const setDoor = (side: 'none' | ElementSceneOpen['side']) => {
    const start = Math.min(90, point);
    patch({ open: side === 'none' ? undefined : { ...(open ?? { from: start, to: start + 10 }), side } });
  };
  return (
    <div className="sx-scenefields">
      <Field label="Panggung 3D">
        <Seg
          label="Mode 3D"
          options={DEPTH_MODES}
          value={passAt !== undefined ? 'depth' : 'stuck'}
          onChange={(mode) => patch(mode === 'depth' ? { at: point, passAt: Math.min(SCENE_LIMITS.passMax, point + 40) } : { passAt: undefined })}
        />
      </Field>
      {scene && passAt !== undefined && (
        <>
          <Slider label="Pas di layar saat" value={scene.at} min={0} max={100} format={pct} onChange={(v) => patch({ at: v }, 'at')} />
          <Slider
            label="Jarak dari kamera"
            value={distanceStep(scene.at, passAt)}
            min={0}
            max={100}
            step={0.1}
            format={() => (passAt > 100 ? 'Tidak pernah dilewati' : `Dilewati di ${pct(passAt)}`)}
            onChange={(v) => patch({ passAt: passFromStep(scene.at, v) }, 'pass')}
          />
          <NumberBox
            label="Dilewati kamera saat"
            unit="%"
            value={passAt}
            min={Math.ceil(scene.at) + SCENE_LIMITS.minGap}
            max={SCENE_LIMITS.passMax}
            onCommit={(v) => patch({ passAt: v }, 'pass')}
          />
          <div className="sx-hint">Dua gambar dengan angka yang sama membesar serempak. Di atas 100% jadi latar jauh.</div>
        </>
      )}
      <Slider label="Muncul" value={from} min={0} max={99} format={(v) => (v === 0 ? 'Sejak awal' : pct(v))} onChange={(v) => patch({ from: v }, 'from')} />
      <Slider label="Hilang" value={to} min={1} max={100} format={(v) => (v === 100 ? 'Tidak hilang' : pct(v))} onChange={(v) => patch({ to: v }, 'to')} />
      <Field label="Terbuka seperti pintu">
        <Seg label="Terbuka seperti pintu" options={DOOR_SIDES} value={open?.side ?? 'none'} onChange={setDoor} />
      </Field>
      {open && (
        <>
          <Slider label="Mulai terbuka" value={open.from} min={0} max={99} format={pct} onChange={(v) => patch({ open: { ...open, from: v } }, 'open-from')} />
          <Slider label="Terbuka penuh" value={open.to} min={1} max={100} format={pct} onChange={(v) => patch({ open: { ...open, to: v } }, 'open-to')} />
        </>
      )}
    </div>
  );
}
