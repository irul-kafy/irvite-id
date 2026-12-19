import React from 'react';
import type { CanvasElement } from '../../utils/template-studio-model';
import { hasActiveTextEffect, joinHexAlpha, splitHexAlpha, TEXT_SHADOW_DEFAULT, TEXT_STYLE_LIMITS } from '../../utils/text-style';
import { ChipRow, ColorBox, Slider, Toggle, hexOr } from './inspector-controls';

type PatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;

const TRANSFORM_OPTIONS = [
  { id: 'none', label: 'Normal' },
  { id: 'uppercase', label: 'BESAR' },
  { id: 'lowercase', label: 'kecil' },
  { id: 'capitalize', label: 'Kapital' },
] as const;

const DECORATION_OPTIONS = [
  { id: 'none', label: 'Tidak ada' },
  { id: 'underline', label: 'Garis bawah' },
  { id: 'line-through', label: 'Coret' },
] as const;

/** Letter spacing, line height, case, underline and custom shadow (Fase E1). Hook-free. */
export function TextStyleFields({ element, onPatch }: { element: CanvasElement; onPatch: PatchFn }) {
  const id = element.id;
  const { letterSpacing, lineHeight, shadowOffset, shadowBlur } = TEXT_STYLE_LIMITS;
  const shadowOn = element.textShadowColor !== undefined;
  const { rgb, alphaPct } = splitHexAlpha(element.textShadowColor ?? TEXT_SHADOW_DEFAULT.textShadowColor);
  return (
    <>
      <Slider
        label="Jarak huruf"
        value={element.letterSpacingPx ?? letterSpacing.def}
        min={letterSpacing.min}
        max={letterSpacing.max}
        step={letterSpacing.step}
        unit=" px"
        onChange={(letterSpacingPx) => onPatch({ letterSpacingPx }, `letter-${id}`)}
      />
      <Slider
        label="Tinggi baris"
        value={element.lineHeight ?? lineHeight.def}
        min={lineHeight.min}
        max={lineHeight.max}
        step={lineHeight.step}
        format={(v) => v.toFixed(2)}
        onChange={(v) => onPatch({ lineHeight: v }, `line-${id}`)}
      />
      <ChipRow
        label="Huruf"
        options={TRANSFORM_OPTIONS}
        value={element.textTransform ?? 'none'}
        onChange={(v) => onPatch({ textTransform: v === 'none' ? undefined : v })}
      />
      <ChipRow
        label="Garis"
        options={DECORATION_OPTIONS}
        value={element.textDecoration ?? 'none'}
        onChange={(v) => onPatch({ textDecoration: v === 'none' ? undefined : v })}
      />
      {hasActiveTextEffect(element) ? (
        <p className="studio-field__hint" data-testid="shadow-silenced-hint">
          Efek teks bawaan sedang aktif, jadi bayangan khusus tidak dipakai. Matikan efeknya untuk mengatur bayangan.
        </p>
      ) : (
      <Toggle
        label="Bayangan"
        checked={shadowOn}
        onChange={(on) =>
          onPatch(
            on
              ? { ...TEXT_SHADOW_DEFAULT }
              : { textShadowColor: undefined, textShadowX: undefined, textShadowY: undefined, textShadowBlur: undefined },
          )
        }
      />
      )}
      {shadowOn && !hasActiveTextEffect(element) && (
        <>
          <ColorBox
            label="Warna bayangan"
            value={hexOr(rgb, '#000000')}
            onChange={(c) => onPatch({ textShadowColor: joinHexAlpha(c, alphaPct) }, `shadow-color-${id}`)}
          />
          <Slider
            label="Kekuatan bayangan"
            value={alphaPct}
            min={0}
            max={100}
            unit="%"
            onChange={(pct) => onPatch({ textShadowColor: joinHexAlpha(rgb, pct) }, `shadow-alpha-${id}`)}
          />
          <Slider
            label="Geser mendatar"
            value={element.textShadowX ?? TEXT_SHADOW_DEFAULT.textShadowX}
            min={shadowOffset.min}
            max={shadowOffset.max}
            step={shadowOffset.step}
            unit=" px"
            onChange={(textShadowX) => onPatch({ textShadowX }, `shadow-x-${id}`)}
          />
          <Slider
            label="Geser tegak"
            value={element.textShadowY ?? TEXT_SHADOW_DEFAULT.textShadowY}
            min={shadowOffset.min}
            max={shadowOffset.max}
            step={shadowOffset.step}
            unit=" px"
            onChange={(textShadowY) => onPatch({ textShadowY }, `shadow-y-${id}`)}
          />
          <Slider
            label="Blur"
            value={element.textShadowBlur ?? TEXT_SHADOW_DEFAULT.textShadowBlur}
            min={shadowBlur.min}
            max={shadowBlur.max}
            step={shadowBlur.step}
            unit=" px"
            onChange={(textShadowBlur) => onPatch({ textShadowBlur }, `shadow-blur-${id}`)}
          />
        </>
      )}
    </>
  );
}
