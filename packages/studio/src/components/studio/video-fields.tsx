import React from 'react';
import type { CanvasElement } from '../../utils/template-studio-model';
import { ChipRow, Field, Seg, Slider } from './inspector-controls';
import { VideoThumb } from './panel-assets';
import type { StudioVideoAsset } from './use-video-assets';

type PatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;

const VIDEO_MODES: ReadonlyArray<{ id: NonNullable<CanvasElement['videoMode']>; label: string }> = [
  { id: 'autoplay', label: 'Otomatis (tanpa suara)' },
  { id: 'tap', label: 'Ketuk untuk putar' },
];

const VIDEO_FITS: ReadonlyArray<{ id: NonNullable<CanvasElement['videoFit']>; label: string }> = [
  { id: 'cover', label: 'Penuh' },
  { id: 'contain', label: 'Utuh' },
];

/** Thumbnail picker of the template videos (poster + play badge). */
export function VideoPicker({
  label,
  videos,
  value,
  onPick,
  emptyHint,
}: {
  label: string;
  videos: readonly StudioVideoAsset[];
  value: number | undefined;
  onPick: (order: number) => void;
  emptyHint: string;
}) {
  if (videos.length === 0) return <div className="sx-hint">{emptyHint}</div>;
  return (
    <div className="sx-assets sx-assets--mini" role="group" aria-label={label}>
      {videos.map((v) => (
        <button
          key={v.order}
          type="button"
          className={`sx-asset${v.order === value ? ' on' : ''}`}
          aria-pressed={v.order === value}
          aria-label={`Pakai video ${v.order + 1}`}
          title={`Pakai video ${v.order + 1}`}
          onClick={() => onPick(v.order)}
        >
          <VideoThumb poster={v.poster} />
        </button>
      ))}
    </div>
  );
}

interface VideoFieldsProps {
  element: CanvasElement;
  part: 'isi' | 'gaya';
  onPatch: PatchFn;
  videos?: readonly StudioVideoAsset[];
}

/** Video element controls: source and play mode (Isi); frame fill and corners (Gaya). */
export function VideoFields({ element, part, onPatch, videos = [] }: VideoFieldsProps) {
  if (part === 'isi') {
    const mode = element.videoMode ?? 'autoplay';
    return (
      <>
        <Field label="Video">
          <VideoPicker
            label="Video"
            videos={videos}
            value={element.videoAssetOrder}
            // Only the source changes: the box keeps its place and size, like Ganti foto.
            onPick={(videoAssetOrder) => {
              if (videoAssetOrder !== element.videoAssetOrder) onPatch({ videoAssetOrder });
            }}
            emptyHint="Unggah video di Aset untuk dipakai di sini."
          />
        </Field>
        <Field label="Cara putar">
          <Seg label="Cara putar" options={VIDEO_MODES} value={mode} onChange={(videoMode) => onPatch({ videoMode })} />
        </Field>
        {mode === 'tap' && (
          <div className="sx-hint">Video bersuara diputar saat tamu mengetuknya. Musik latar dijeda selama video diputar.</div>
        )}
      </>
    );
  }
  return (
    <>
      <ChipRow label="Isi bingkai" options={VIDEO_FITS} value={element.videoFit ?? 'cover'} onChange={(videoFit) => onPatch({ videoFit })} />
      <Slider
        label="Sudut"
        value={element.cornerRadiusPx ?? 0}
        min={0}
        max={200}
        unit=" px"
        onChange={(cornerRadiusPx) => onPatch({ cornerRadiusPx }, `radius-${element.id}`)}
      />
    </>
  );
}
