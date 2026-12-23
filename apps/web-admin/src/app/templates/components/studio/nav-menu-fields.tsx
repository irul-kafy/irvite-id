'use client';

import React from 'react';
import type { CanvasElement, NavDock, NavIcon, NavItem, NavLayout, TemplateConfigV1 } from '../../utils/template-studio-model';
import { NAV_ICONS, NAV_LIMITS, navTargets } from '../../utils/nav-music';
import { blockLabel } from '../../utils/studio-blocks';
import { joinHexAlpha, splitHexAlpha } from '../../utils/text-style';
import { ColorBox, Field, Seg, Slider, Toggle, hexOr } from './inspector-controls';
import { NAV_ICON_LABELS, NavIconSvg } from './nav-icons';
import { FONT_FAMILY_OPTIONS } from './widget-style-fields';

type PatchFn = (patch: Partial<CanvasElement>, mergeKey?: string) => void;
type NavFontFamily = NonNullable<CanvasElement['navFontFamily']>;

const MIN_BODY_CONTRAST = 4.5;
const HEX_RE = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseHex(hex: string): Rgba | null {
  const m = HEX_RE.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}

function toHex(r: number, g: number, b: number): string {
  const part = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

function luminance(c: Rgba): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

function contrastRatio(a: string, b: string): number {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return 1;
  const la = luminance(ca);
  const lb = luminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function solidOver(color: string, base: string): string {
  const fg = parseHex(color);
  const bg = parseHex(base);
  if (!fg || !bg) return base;
  const mix = (f: number, b: number) => f * fg.a + b * (1 - fg.a);
  return toHex(mix(fg.r, bg.r), mix(fg.g, bg.g), mix(fg.b, bg.b));
}

/**
 * True when an author-set menu text or active colour has WCAG contrast below 4.5:1
 * against the menu surface (navBgColor composited over theme background, or theme background).
 */
export function weakNavContrast(
  el: Pick<CanvasElement, 'navTextColor' | 'navActiveColor' | 'navBgColor'>,
  theme: { primaryColor: string; backgroundColor: string },
): boolean {
  if (el.navTextColor === undefined && el.navActiveColor === undefined) return false;
  const base = hexOr(theme.backgroundColor, '#FFFFFF');
  const surface = el.navBgColor ? solidOver(el.navBgColor, base) : base;
  if (el.navTextColor !== undefined && contrastRatio(el.navTextColor, surface) < MIN_BODY_CONTRAST) return true;
  if (el.navActiveColor !== undefined && contrastRatio(el.navActiveColor, surface) < MIN_BODY_CONTRAST) return true;
  return false;
}

const NAV_DOCK_OPTIONS: ReadonlyArray<{ id: NavDock; label: string }> = [
  { id: 'top', label: 'Atas' },
  { id: 'bottom', label: 'Bawah' },
];

const NAV_LAYOUT_OPTIONS: ReadonlyArray<{ id: NavLayout; label: string }> = [
  { id: 'column', label: 'Ikon di atas' },
  { id: 'row', label: 'Ikon di samping' },
];

const FOLLOW_THEME = 'Ikut tema';

interface NavMenuFieldsProps {
  element: CanvasElement;
  config: TemplateConfigV1;
  tab: 'isi' | 'gaya';
  onPatch: PatchFn;
}

function cutLabel(raw: string): string {
  return raw.slice(0, NAV_LIMITS.maxLabel).trimEnd();
}

/** Inspector fields for the `navMenu` element (Fase D3). Hook-free. */
export function NavMenuFields({ element, config, tab, onPatch }: NavMenuFieldsProps) {
  const id = element.id;

  if (tab === 'isi') {
    const items = element.navItems ?? [];
    const targets = navTargets(config);
    const targetById = new Map(targets.map((b) => [b.id, b]));
    const full = items.length >= NAV_LIMITS.maxItems;

    const fallbackLabel = (blockId: string): string => {
      const target = targetById.get(blockId);
      const name = target ? cutLabel(blockLabel(target)) : '';
      return name || 'Bagian';
    };

    const setItems = (next: NavItem[], mergeKey?: string) => onPatch({ navItems: next }, mergeKey);

    const updateItem = (idx: number, patch: Partial<NavItem>, mergeKey?: string) => {
      const next = items.map((item, i) => {
        if (i !== idx) return item;
        const merged: NavItem = { ...item, ...patch };
        if (patch.icon === undefined && 'icon' in patch) delete merged.icon;
        return merged;
      });
      setItems(next, mergeKey);
    };

    const moveItem = (idx: number, delta: -1 | 1) => {
      const to = idx + delta;
      if (to < 0 || to >= items.length) return;
      const next = [...items];
      const [moved] = next.splice(idx, 1);
      next.splice(to, 0, moved!);
      setItems(next);
    };

    const removeItem = (idx: number) => setItems(items.filter((_, i) => i !== idx));

    const addItem = () => {
      if (full || targets.length === 0) return;
      const used = new Set(items.map((i) => i.blockId));
      const pick = targets.find((b) => !used.has(b.id)) ?? targets[0]!;
      setItems([...items, { blockId: pick.id, label: cutLabel(blockLabel(pick)) || 'Bagian' }]);
    };

    return (
      <>
        <div className="sx-field">
          <span className="sx-field__row">
            Item menu
            <em>{items.length}/{NAV_LIMITS.maxItems}</em>
          </span>
        </div>

        {items.length === 0 ? (
          <div className="sx-hint">Menu belum punya item. Tambahkan minimal satu bagian.</div>
        ) : (
          <div className="sx-nav-items">
            {items.map((item, idx) => {
              const missing = !targetById.has(item.blockId);
              return (
                <div key={`${item.blockId}-${idx}`} className="sx-nav-item">
                  <div className="sx-nav-item__head">
                    <span className="sx-nav-item__idx">Item {idx + 1}</span>
                    <div className="sx-nav-item__btns">
                      <button
                        type="button"
                        className="sx-layer__btn"
                        disabled={idx === 0}
                        aria-label={`Pindahkan item ${idx + 1} ke atas`}
                        title="Naikkan"
                        onClick={() => moveItem(idx, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="sx-layer__btn"
                        disabled={idx === items.length - 1}
                        aria-label={`Pindahkan item ${idx + 1} ke bawah`}
                        title="Turunkan"
                        onClick={() => moveItem(idx, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="sx-layer__btn sx-layer__btn--danger"
                        aria-label={`Hapus item ${idx + 1}`}
                        title="Hapus item"
                        onClick={() => removeItem(idx)}
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <div className="studio-field">
                    <label className="studio-label" htmlFor={`sx-nav-block-${id}-${idx}`}>
                      Bagian
                    </label>
                    <select
                      id={`sx-nav-block-${id}-${idx}`}
                      className="studio-select"
                      value={item.blockId}
                      onChange={(e) => updateItem(idx, { blockId: e.target.value })}
                    >
                      {missing && <option value={item.blockId}>Bagian tidak ada</option>}
                      {targets.map((b) => (
                        <option key={b.id} value={b.id}>
                          {blockLabel(b)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="studio-field">
                    <label className="studio-label" htmlFor={`sx-nav-label-${id}-${idx}`}>
                      Label
                    </label>
                    <input
                      id={`sx-nav-label-${id}-${idx}`}
                      className="studio-input"
                      value={item.label}
                      maxLength={NAV_LIMITS.maxLabel}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const label = raw.trim() === '' ? fallbackLabel(item.blockId) : raw.slice(0, NAV_LIMITS.maxLabel);
                        updateItem(idx, { label }, `nav-label-${id}-${idx}`);
                      }}
                    />
                  </div>

                  <div className="studio-field">
                    <label className="studio-label" htmlFor={`sx-nav-icon-${id}-${idx}`}>
                      Ikon
                    </label>
                    <div className="sx-nav-icon-row">
                      {item.icon && (
                        <span className="sx-nav-icon-preview" aria-hidden="true">
                          <NavIconSvg icon={item.icon} size={16} />
                        </span>
                      )}
                      <select
                        id={`sx-nav-icon-${id}-${idx}`}
                        className="studio-select"
                        value={item.icon ?? ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateItem(idx, { icon: v === '' ? undefined : (v as NavIcon) });
                        }}
                      >
                        <option value="">Tanpa ikon</option>
                        {NAV_ICONS.map((icon) => (
                          <option key={icon} value={icon}>
                            {NAV_ICON_LABELS[icon]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className="sx-btn sx-btn--ghost"
          disabled={full || targets.length === 0}
          onClick={addItem}
        >
          Tambah item
        </button>
        {full && <div className="sx-hint">Maksimal {NAV_LIMITS.maxItems} item menu.</div>}
      </>
    );
  }

  const bg = splitHexAlpha(element.navBgColor ?? hexOr(config.theme.backgroundColor, '#FFFFFF'));
  const weak = weakNavContrast(element, config.theme);

  return (
    <>
      <Field label="Posisi">
        <Seg
          label="Posisi"
          options={NAV_DOCK_OPTIONS}
          value={element.navDock ?? 'bottom'}
          onChange={(navDock) => onPatch({ navDock })}
        />
      </Field>

      <Field label="Tata letak item">
        <Seg
          label="Tata letak item"
          options={NAV_LAYOUT_OPTIONS}
          value={element.navLayout ?? 'column'}
          onChange={(navLayout) => onPatch({ navLayout })}
        />
      </Field>

      <div className="studio-field">
        <label className="studio-label" htmlFor={`sx-nav-font-${id}`}>
          Font
        </label>
        <select
          id={`sx-nav-font-${id}`}
          className="studio-select"
          value={element.navFontFamily ?? ''}
          onChange={(e) =>
            onPatch({ navFontFamily: e.target.value === '' ? undefined : (e.target.value as NavFontFamily) })
          }
        >
          <option value="">{FOLLOW_THEME}</option>
          {FONT_FAMILY_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <Slider
        label="Ukuran huruf"
        value={element.navFontSize ?? 12}
        min={NAV_LIMITS.fontMin}
        max={NAV_LIMITS.fontMax}
        step={1}
        unit=" px"
        onChange={(navFontSize) => onPatch({ navFontSize }, `nav-size-${id}`)}
      />

      <Toggle
        label="Warna teks"
        checked={element.navTextColor !== undefined}
        onChange={(on) => onPatch({ navTextColor: on ? hexOr(config.theme.textColor, '#1C2420') : undefined })}
      />
      {element.navTextColor !== undefined && (
        <ColorBox
          label="Warna teks"
          value={hexOr(element.navTextColor, '#1C2420')}
          onChange={(navTextColor) => onPatch({ navTextColor }, `nav-text-${id}`)}
        />
      )}

      <Toggle
        label="Warna item aktif"
        checked={element.navActiveColor !== undefined}
        onChange={(on) => onPatch({ navActiveColor: on ? hexOr(config.theme.primaryColor, '#19382C') : undefined })}
      />
      {element.navActiveColor !== undefined && (
        <ColorBox
          label="Warna item aktif"
          value={hexOr(element.navActiveColor, '#19382C')}
          onChange={(navActiveColor) => onPatch({ navActiveColor }, `nav-active-${id}`)}
        />
      )}

      <Toggle
        label="Warna latar"
        checked={element.navBgColor !== undefined}
        onChange={(on) => onPatch({ navBgColor: on ? hexOr(config.theme.backgroundColor, '#FFFFFF') : undefined })}
      />
      {element.navBgColor !== undefined && (
        <>
          <ColorBox
            label="Warna latar"
            value={hexOr(bg.rgb, '#FFFFFF')}
            onChange={(c) => onPatch({ navBgColor: joinHexAlpha(c, bg.alphaPct) }, `nav-bg-${id}`)}
          />
          <Slider
            label="Kekuatan latar"
            value={bg.alphaPct}
            min={0}
            max={100}
            unit="%"
            onChange={(pct) => onPatch({ navBgColor: joinHexAlpha(bg.rgb, pct) }, `nav-bg-alpha-${id}`)}
          />
        </>
      )}

      {weak && <p className="sx-ix-help sx-ix-help--warn">Warna teks menu sulit dibaca di atas latarnya.</p>}
    </>
  );
}
