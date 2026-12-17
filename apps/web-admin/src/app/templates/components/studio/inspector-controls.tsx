'use client';

import React, { useRef, useState } from 'react';
import { finalNumberCommit, liveNumberCommit } from '../../utils/number-draft';

/** Small form controls shared by the block and element inspectors (mockup look). */

export function InspectorTabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  onChange: (tab: T) => void;
  label: string;
}) {
  return (
    <div className="sx-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          className={active === t.id ? 'on' : ''}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ReadonlyArray<{ id: T; label: string; disabled?: boolean; title?: string }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="sx-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className={value === o.id ? 'on' : ''}
          aria-pressed={value === o.id}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="sx-field">
      {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
      {children}
    </div>
  );
}

/** Range + value readout. `onChange` fires while dragging (callers pass a merge key). */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  format,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  unit?: string;
  format?: (v: number) => string;
  onChange: (value: number) => void;
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <div className="sx-field">
      <span className="sx-field__row">
        {label}
        <em>{format ? format(value) : `${value}${unit}`}</em>
      </span>
      <input
        type="range"
        className="sx-range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--sx-fill': `${Math.min(100, Math.max(0, pct))}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

/**
 * Number box. While typing only a complete in-range value is committed (the draft is
 * never overwritten under the cursor); blur / Enter clamps and commits; Escape reverts
 * to the value it had when focused.
 */
export function NumberBox({
  label,
  value,
  min,
  max,
  unit = 'px',
  onCommit,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onCommit: (value: number) => void;
  disabled?: boolean;
}) {
  const shown = String(Math.round(value));
  const [draft, setDraft] = useState(shown);
  const [prev, setPrev] = useState(shown);
  const [focused, setFocused] = useState(false);
  const startRef = useRef(Math.round(value));
  const skipBlurRef = useRef(false);
  if (shown !== prev) {
    setPrev(shown);
    if (!focused) setDraft(shown);
  }
  const commit = (n: number) => {
    if (n !== Math.round(value)) onCommit(n);
  };
  return (
    <label className="sx-num">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        disabled={disabled}
        value={draft}
        onFocus={() => {
          setFocused(true);
          startRef.current = Math.round(value);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const live = liveNumberCommit(e.target.value, min, max);
          if (live !== null) commit(live);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            skipBlurRef.current = true;
            commit(startRef.current);
            setDraft(String(startRef.current));
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          setFocused(false);
          if (skipBlurRef.current) {
            skipBlurRef.current = false;
            return;
          }
          const final = finalNumberCommit(e.currentTarget.value, min, max, Math.round(value));
          commit(final);
          setDraft(String(final));
        }}
      />
      <em>{unit}</em>
    </label>
  );
}

export function ColorBox({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="sx-color" title={label}>
      <span className="sx-color__sw" style={{ background: value }} />
      <span className="sx-color__v">{value.toUpperCase()}</span>
      <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function Toggle({ label, checked, disabled, title, onChange }: { label: string; checked: boolean; disabled?: boolean; title?: string; onChange: (v: boolean) => void }) {
  return (
    <label className={`sx-toggle${disabled ? ' is-disabled' : ''}`} title={title}>
      <span>{label}</span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** `#rrggbb` for a color input, or the fallback. */
export function hexOr(value: string | undefined, fallback: string): string {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

/** Labelled, wrapping segmented chips (same look as `Seg`, for long option lists). */
export function ChipRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      <div className="sx-seg sx-seg--wrap" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className={value === o.id ? 'on' : undefined}
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </Field>
  );
}
