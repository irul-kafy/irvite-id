'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_STUDIO_FONT_MAP,
  STUDIO_FONTS,
  STUDIO_FONT_BY_KEY,
  STUDIO_FONT_CATEGORIES,
  filterStudioFonts,
  loadGoogleFontsInDocument,
  type StudioFontCategory,
  type StudioFontMap,
} from '../../utils/studio-fonts';

export interface FontPickerProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  fontMap?: StudioFontMap;
  /** Shows "Ikut tema" option (value ""). Used for widget & navMenu overrides. */
  allowInheritTheme?: boolean;
  /** Shows "Ikut Font Judul Tema" ("heading") and "Ikut Font Isi Tema" ("body"). */
  allowThemeRoles?: boolean;
  /** Optional short labels for heading/body role options (e.g. SelectionToolbar). */
  roleLabels?: { heading?: string; body?: string };
  /** 'panel' renders inline in sidebar drawers; 'toolbar' renders compact floating popover. */
  variant?: 'panel' | 'toolbar';
  /** Optional specimen preview line shown on the closed trigger button (e.g. TypographyControls). */
  specimenText?: string;
  specimenSize?: string;
}

const INHERIT_LABEL = 'Ikut tema';
const HEADING_ROLE_LABEL = 'Ikut Font Judul Tema';
const BODY_ROLE_LABEL = 'Ikut Font Isi Tema';

const INITIAL_ALL_PREVIEW_COUNT = 24;
const LOAD_MORE_STEP = 24;

function resolveTriggerLabel(
  value: string,
  fontMap: StudioFontMap,
  allowInheritTheme: boolean,
  headingRoleLabel: string,
  bodyRoleLabel: string,
): { label: string; className: string; family?: string; isRole: boolean } {
  if (value === '' && allowInheritTheme) {
    return { label: INHERIT_LABEL, className: '', isRole: true };
  }
  if (value === 'heading') {
    return { label: headingRoleLabel, className: '', isRole: true };
  }
  if (value === 'body') {
    return { label: bodyRoleLabel, className: '', isRole: true };
  }
  const info = fontMap[value];
  const entry = STUDIO_FONT_BY_KEY[value];
  if (info) {
    return { label: info.label, className: info.className, family: info.family, isRole: false };
  }
  if (entry) {
    return { label: entry.label, className: '', family: entry.family, isRole: false };
  }
  return { label: value || INHERIT_LABEL, className: '', isRole: true };
}

export function FontPicker({
  id,
  label,
  value,
  onChange,
  disabled = false,
  fontMap = DEFAULT_STUDIO_FONT_MAP,
  allowInheritTheme = false,
  allowThemeRoles = false,
  roleLabels,
  variant = 'panel',
  specimenText,
  specimenSize,
}: FontPickerProps) {
  const headingRoleLabel = roleLabels?.heading ?? HEADING_ROLE_LABEL;
  const bodyRoleLabel = roleLabels?.body ?? BODY_ROLE_LABEL;
  const isToolbar = variant === 'toolbar';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<StudioFontCategory | 'all'>('all');
  const [visibleCount, setVisibleCount] = useState(INITIAL_ALL_PREVIEW_COUNT);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => filterStudioFonts(query, category), [query, category]);
  const isUnfiltered = query.trim() === '';
  const displayed = isUnfiltered ? filtered.slice(0, visibleCount) : filtered;
  const remainingCount = filtered.length - displayed.length;
  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: STUDIO_FONTS.length };
    for (const f of STUDIO_FONTS) {
      map[f.category] = (map[f.category] ?? 0) + 1;
    }
    return map;
  }, []);

  const qLower = query.trim().toLowerCase();
  const showInheritOption =
    allowInheritTheme &&
    category === 'all' &&
    (!qLower || INHERIT_LABEL.toLowerCase().includes(qLower) || 'tema'.includes(qLower));
  const showHeadingRole =
    allowThemeRoles &&
    category === 'all' &&
    (!qLower || headingRoleLabel.toLowerCase().includes(qLower) || 'judul'.includes(qLower));
  const showBodyRole =
    allowThemeRoles &&
    category === 'all' &&
    (!qLower || bodyRoleLabel.toLowerCase().includes(qLower) || 'isi'.includes(qLower));

  // Always load the currently selected font so the closed trigger displays its real typeface.
  useEffect(() => {
    if (value && STUDIO_FONT_BY_KEY[value]) {
      loadGoogleFontsInDocument([value]);
    }
  }, [value]);

  // Load only the currently visible slice / active category when the picker is open.
  const displayedKeySig = displayed.map((f) => f.key).join(',');
  useEffect(() => {
    if (!open || !displayedKeySig) return;
    loadGoogleFontsInDocument(displayedKeySig.split(','));
  }, [open, displayedKeySig]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open]);

  // Close floating toolbar popover on outside click.
  useEffect(() => {
    if (!open || !isToolbar) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, isToolbar]);

  const current = resolveTriggerLabel(value, fontMap, allowInheritTheme, headingRoleLabel, bodyRoleLabel);

  const selectValue = (nextValue: string) => {
    if (nextValue && STUDIO_FONT_BY_KEY[nextValue]) {
      loadGoogleFontsInDocument([nextValue]);
    }
    onChange(nextValue);
    setOpen(false);
    setQuery('');
  };

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!isUnfiltered || remainingCount <= 0) return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 48) {
      setVisibleCount((prev) => Math.min(filtered.length, prev + LOAD_MORE_STEP));
    }
  };

  const panelId = id ? `${id}-panel` : undefined;

  return (
    <div
      ref={rootRef}
      className={`sx-font-picker${isToolbar ? ' sx-font-picker--toolbar' : ''}`}
      data-open={open ? 'true' : 'false'}
    >
      <button
        id={id}
        type="button"
        className={`sx-font-picker__trigger${isToolbar ? ' sx-font-picker__trigger--toolbar' : ''}${open ? ' sx-font-picker__trigger--open' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={label ? `${label}: ${current.label}` : undefined}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => {
            if (!prev) {
              setVisibleCount(INITIAL_ALL_PREVIEW_COUNT);
            }
            return !prev;
          });
        }}
      >
        <span className="sx-font-picker__current">
          <span
            className={`sx-font-picker__current-name${current.className ? ` ${current.className}` : ''}`}
            style={!current.isRole && current.family ? { fontFamily: current.family } : undefined}
          >
            {current.label}
          </span>
          {specimenText ? (
            <span
              className={`sx-font-picker__specimen${current.className ? ` ${current.className}` : ''}`}
              style={{
                ...(current.family ? { fontFamily: current.family } : {}),
                ...(specimenSize ? { fontSize: specimenSize } : {}),
              }}
            >
              {specimenText}
            </span>
          ) : null}
        </span>
        <svg
          className="sx-font-picker__chev"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M5 7.5l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && !disabled ? (
        <div
          id={panelId}
          className={`sx-font-picker__panel${isToolbar ? ' sx-font-picker__panel--popover' : ''}`}
          role="dialog"
          aria-label={label ? `Pilih ${label}` : 'Pilih font'}
        >
          <div className="sx-font-picker__search-row">
            <input
              ref={searchInputRef}
              type="search"
              className="studio-input sx-font-picker__search"
              placeholder={`Cari dari ${STUDIO_FONTS.length} font…`}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleCount(INITIAL_ALL_PREVIEW_COUNT);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setOpen(false);
                }
              }}
            />
          </div>

          <div className="sx-font-picker__cats" role="group" aria-label="Kategori font">
            {STUDIO_FONT_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  className={`sx-font-picker__cat${active ? ' on' : ''}`}
                  onClick={() => {
                    setCategory(cat.id);
                    setVisibleCount(INITIAL_ALL_PREVIEW_COUNT);
                  }}
                >
                  {cat.label} ({categoryCounts[cat.id] ?? 0})
                </button>
              );
            })}
          </div>

          <div
            className="sx-font-picker__list"
            role="listbox"
            aria-label={label ? `Daftar ${label}` : 'Daftar font'}
            onScroll={handleListScroll}
          >
            {showInheritOption ? (
              <button
                type="button"
                role="option"
                aria-selected={value === ''}
                className={`sx-font-picker__opt sx-font-picker__opt--role${value === '' ? ' on' : ''}`}
                onClick={() => selectValue('')}
              >
                <span>{INHERIT_LABEL}</span>
              </button>
            ) : null}
            {showHeadingRole ? (
              <button
                type="button"
                role="option"
                aria-selected={value === 'heading'}
                className={`sx-font-picker__opt sx-font-picker__opt--role${value === 'heading' ? ' on' : ''}`}
                onClick={() => selectValue('heading')}
              >
                <span>{headingRoleLabel}</span>
              </button>
            ) : null}
            {showBodyRole ? (
              <button
                type="button"
                role="option"
                aria-selected={value === 'body'}
                className={`sx-font-picker__opt sx-font-picker__opt--role${value === 'body' ? ' on' : ''}`}
                onClick={() => selectValue('body')}
              >
                <span>{bodyRoleLabel}</span>
              </button>
            ) : null}

            {displayed.map((font) => {
              const info = fontMap[font.key];
              const isSelected = value === font.key;
              const fontFamily = info?.family ?? font.family;
              const className = info?.className ?? '';
              return (
                <button
                  key={font.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`sx-font-picker__opt${isSelected ? ' on' : ''}`}
                  onClick={() => selectValue(font.key)}
                >
                  <span className="sx-font-picker__opt-meta">
                    <span className="sx-font-picker__opt-name">{font.label}</span>
                    {font.sampleText ? (
                      <span
                        className={`sx-font-picker__opt-sample sx-font-picker__opt-sample--rtl${className ? ` ${className}` : ''}`}
                        dir="rtl"
                        style={{ fontFamily }}
                      >
                        {font.sampleText}
                      </span>
                    ) : (
                      <span
                        className={`sx-font-picker__opt-sample${className ? ` ${className}` : ''}`}
                        style={{ fontFamily }}
                      >
                        Anindya &amp; Rafi
                      </span>
                    )}
                  </span>
                  {isSelected ? (
                    <span className="sx-font-picker__check" aria-hidden="true">✓</span>
                  ) : null}
                </button>
              );
            })}

            {displayed.length === 0 && !showInheritOption && !showHeadingRole && !showBodyRole ? (
              <div className="sx-font-picker__empty">Font tidak ditemukan.</div>
            ) : null}

            {remainingCount > 0 ? (
              <button
                type="button"
                className="sx-font-picker__more"
                onClick={() => setVisibleCount((prev) => prev + LOAD_MORE_STEP)}
              >
                Muat {Math.min(remainingCount, LOAD_MORE_STEP)} font lagi ({remainingCount} tersisa)
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
