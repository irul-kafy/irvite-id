import React from 'react';
import type { CanvasElement, ThemeColors, WidgetStyle } from '../../utils/template-studio-model';
import { joinHexAlpha, splitHexAlpha } from '../../utils/text-style';
import { WIDGET_STYLE_LIMITS, patchWidgetStyle } from '../../utils/widget-style';
import { ColorBox, Slider, Toggle, hexOr } from './inspector-controls';

type PatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;
type FontFamily = NonNullable<CanvasElement['fontFamily']>;

/** The font choices of the text element and of a widget: same order, values and labels. */
export const FONT_FAMILY_OPTIONS: ReadonlyArray<{ id: FontFamily; label: string }> = [
  { id: 'heading', label: 'Ikut Font Judul Tema' },
  { id: 'body', label: 'Ikut Font Isi Tema' },
  { id: 'PLAYFAIR_DISPLAY', label: 'Playfair Display' },
  { id: 'LORA', label: 'Lora' },
  { id: 'MONTSERRAT', label: 'Montserrat' },
  { id: 'INTER', label: 'Inter' },
];

/** Width and radius the slider rests at while the option is unset ("Ikut tema"). */
const REST_BORDER_WIDTH = 1;
const REST_CORNER_RADIUS = 16;
const FOLLOW_THEME = 'Ikut tema';

interface WidgetStyleFieldsProps {
  element: CanvasElement;
  theme: ThemeColors;
  onPatch: PatchFn;
}

/**
 * "Gaya widget" (Fase E2): text, accent, background and border colours, border width, corner radius and font of
 * one data widget. An option that is off follows the theme (field absent); turning the last one off removes the
 * whole widgetStyle. Hook-free, like `TextStyleFields`.
 */
export function WidgetStyleFields({ element, theme, onPatch }: WidgetStyleFieldsProps) {
  const id = element.id;
  const ws = element.widgetStyle;
  const edit = (patch: Partial<WidgetStyle>, mergeKey?: string) =>
    onPatch({ widgetStyle: patchWidgetStyle(ws, patch) }, mergeKey);

  const bg = splitHexAlpha(ws?.backgroundColor ?? '#FFFFFF');
  const border = splitHexAlpha(ws?.borderColor ?? theme.primaryColor);

  return (
    <div className="sx-ix">
      <div className="sx-ix__title">Gaya widget</div>

      <Toggle
        label="Warna teks"
        checked={ws?.textColor !== undefined}
        onChange={(on) => edit({ textColor: on ? hexOr(theme.textColor, '#222222') : undefined })}
      />
      {ws?.textColor !== undefined && (
        <ColorBox
          label="Warna teks"
          value={hexOr(ws.textColor, '#222222')}
          onChange={(textColor) => edit({ textColor }, `ws-text-${id}`)}
        />
      )}

      <Toggle
        label="Warna aksen"
        checked={ws?.accentColor !== undefined}
        onChange={(on) => edit({ accentColor: on ? hexOr(theme.primaryColor, '#19382C') : undefined })}
      />
      {ws?.accentColor !== undefined && (
        <ColorBox
          label="Warna aksen"
          value={hexOr(ws.accentColor, '#19382C')}
          onChange={(accentColor) => edit({ accentColor }, `ws-accent-${id}`)}
        />
      )}

      <Toggle
        label="Warna latar"
        checked={ws?.backgroundColor !== undefined}
        onChange={(on) => edit({ backgroundColor: on ? '#FFFFFF' : undefined })}
      />
      {ws?.backgroundColor !== undefined && (
        <>
          <ColorBox
            label="Warna latar"
            value={hexOr(bg.rgb, '#FFFFFF')}
            onChange={(c) => edit({ backgroundColor: joinHexAlpha(c, bg.alphaPct) }, `ws-bg-${id}`)}
          />
          <Slider
            label="Kekuatan latar"
            value={bg.alphaPct}
            min={0}
            max={100}
            unit="%"
            onChange={(pct) => edit({ backgroundColor: joinHexAlpha(bg.rgb, pct) }, `ws-bg-alpha-${id}`)}
          />
        </>
      )}

      <Toggle
        label="Warna garis"
        checked={ws?.borderColor !== undefined}
        onChange={(on) => edit({ borderColor: on ? hexOr(theme.primaryColor, '#19382C') : undefined })}
      />
      {ws?.borderColor !== undefined && (
        <ColorBox
          label="Warna garis"
          value={hexOr(border.rgb, '#19382C')}
          onChange={(c) => edit({ borderColor: joinHexAlpha(c, border.alphaPct) }, `ws-border-${id}`)}
        />
      )}

      <Slider
        label="Tebal garis"
        value={ws?.borderWidthPx ?? REST_BORDER_WIDTH}
        min={WIDGET_STYLE_LIMITS.borderWidth.min}
        max={WIDGET_STYLE_LIMITS.borderWidth.max}
        step={WIDGET_STYLE_LIMITS.borderWidth.step}
        format={(v) => (ws?.borderWidthPx === undefined ? FOLLOW_THEME : `${v} px`)}
        onChange={(borderWidthPx) => edit({ borderWidthPx }, `ws-width-${id}`)}
      />
      <Slider
        label="Sudut membulat"
        value={ws?.cornerRadiusPx ?? REST_CORNER_RADIUS}
        min={WIDGET_STYLE_LIMITS.cornerRadius.min}
        max={WIDGET_STYLE_LIMITS.cornerRadius.max}
        step={WIDGET_STYLE_LIMITS.cornerRadius.step}
        format={(v) => (ws?.cornerRadiusPx === undefined ? FOLLOW_THEME : `${v} px`)}
        onChange={(cornerRadiusPx) => edit({ cornerRadiusPx }, `ws-radius-${id}`)}
      />

      <div className="studio-field">
        <label className="studio-label" htmlFor={`ws-font-${id}`}>
          Font
        </label>
        <select
          id={`ws-font-${id}`}
          className="studio-select"
          value={ws?.fontFamily ?? ''}
          onChange={(e) => edit({ fontFamily: e.target.value === '' ? undefined : (e.target.value as FontFamily) })}
        >
          <option value="">{FOLLOW_THEME}</option>
          {FONT_FAMILY_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {ws !== undefined && (
        <button type="button" className="sx-linkbtn" onClick={() => onPatch({ widgetStyle: undefined })}>
          Kembalikan ke tema
        </button>
      )}
    </div>
  );
}
