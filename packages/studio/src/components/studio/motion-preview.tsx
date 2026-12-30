'use client';

import React, { useState } from 'react';
import type {
  CanvasElement,
  CoverTransitionId,
  PressEffect,
  PressStyle,
} from '../../utils/template-studio-model';
import { ENTER_EFFECT_OPTIONS, type EnterEffect } from './enter-motion-model';
import { EFFECT_OPTIONS, PRESS_OPTIONS } from './interaction-model';

export type LoopAnimationId = NonNullable<CanvasElement['animation']>;

export const COVER_TRANSITION_OPTIONS: ReadonlyArray<{ id: CoverTransitionId; label: string }> = [
  { id: 'slide-up', label: 'Geser ke atas' },
  { id: 'slide-down', label: 'Geser ke bawah' },
  { id: 'fade-zoom', label: 'Pudar & perbesar' },
  { id: 'fade-blur', label: 'Pudar berkabut' },
  { id: 'split-curtain', label: 'Tirai terbelah' },
  { id: 'split-vertical', label: 'Terbelah atas-bawah' },
  { id: 'iris-out', label: 'Lingkaran mengecil' },
  { id: 'book-flip', label: 'Buka buku 3D' },
  { id: 'envelope-flip', label: 'Lipat amplop 3D' },
  { id: 'zoom-out', label: 'Mengecil & pudar' },
  { id: 'double-door', label: 'Gerbang 3D' },
  { id: 'diagonal-wipe', label: 'Sapu diagonal' },
];

export const LOOP_ANIMATION_OPTIONS: ReadonlyArray<{ id: LoopAnimationId; label: string }> = [
  { id: 'none', label: 'Diam' },
  { id: 'float-slow', label: 'Melayang Pelan' },
  { id: 'float-reverse', label: 'Melayang Balik' },
  { id: 'fly-across', label: 'Melintas' },
  { id: 'sway-gentle', label: 'Goyang Angin' },
  { id: 'pulse-glow', label: 'Berkilau Halus' },
  { id: 'spin-slow', label: 'Putar pelan' },
  { id: 'twinkle', label: 'Kedip bintang' },
  { id: 'heartbeat', label: 'Detak jantung' },
  { id: 'breathe', label: 'Nafas halus' },
  { id: 'drift-down', label: 'Jatuh melayang' },
  { id: 'pendulum', label: 'Goyang bandul' },
];

export interface CoverTransitionPickerProps {
  value: CoverTransitionId;
  onChange: (value: CoverTransitionId) => void;
}

export function CoverTransitionPicker({ value, onChange }: CoverTransitionPickerProps) {
  const [replayTick, setReplayTick] = useState(0);

  return (
    <div className="sx-mp-grid sx-mp-grid--2" role="group" aria-label="Efek buka sampul">
      {COVER_TRANSITION_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            className={`sx-mp-tile sx-mp-tile--cover${active ? ' on' : ''}`}
            aria-pressed={active}
            data-motion-effect={opt.id}
            onClick={() => {
              if (active) setReplayTick((t) => t + 1);
              else onChange(opt.id);
            }}
          >
            <span className="sx-mp-stage sx-mp-stage--cover" aria-hidden="true">
              <span className="sx-mp-cover-under">
                <span className="sx-mp-cover-dot" />
                <span className="sx-mp-cover-line" />
                <span className="sx-mp-cover-line sx-mp-cover-line--short" />
              </span>
              <span
                key={active ? replayTick : 0}
                className={`sx-mp-cover-sheet sx-mp-cover--${opt.id}`}
              >
                <span className="sx-mp-cover-emblem" />
                <span className="sx-mp-cover-cta" />
              </span>
            </span>
            <span className="sx-mp-label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface EnterEffectPickerProps {
  value: EnterEffect;
  disabled?: boolean;
  onChange: (value: EnterEffect) => void;
}

export function EnterEffectPicker({ value, disabled = false, onChange }: EnterEffectPickerProps) {
  const [replayTick, setReplayTick] = useState(0);

  return (
    <div className="sx-mp-grid sx-mp-grid--3" role="group" aria-label="Efek animasi masuk">
      {ENTER_EFFECT_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            className={`sx-mp-tile sx-mp-tile--compact${active ? ' on' : ''}`}
            data-motion-effect={opt.id}
            onClick={() => {
              if (disabled) return;
              if (active) setReplayTick((t) => t + 1);
              else onChange(opt.id);
            }}
          >
            <span className="sx-mp-stage sx-mp-stage--enter" aria-hidden="true">
              <span
                key={active ? replayTick : 0}
                className={`sx-mp-chip sx-mp-enter--${opt.id}`}
              >
                <span className="sx-mp-chip-bar" />
              </span>
            </span>
            <span className="sx-mp-label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface LoopAnimationPickerProps {
  value: LoopAnimationId;
  onChange: (value: LoopAnimationId) => void;
}

export function LoopAnimationPicker({ value, onChange }: LoopAnimationPickerProps) {
  return (
    <div className="sx-mp-grid sx-mp-grid--3" role="group" aria-label="Gerak Berulang">
      {LOOP_ANIMATION_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            className={`sx-mp-tile sx-mp-tile--compact${active ? ' on' : ''}`}
            data-motion-effect={opt.id}
            onClick={() => onChange(opt.id)}
          >
            <span className="sx-mp-stage sx-mp-stage--loop" aria-hidden="true">
              <span className={`sx-mp-orb sx-mp-loop--${opt.id}`} />
            </span>
            <span className="sx-mp-label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface PressStylePickerProps {
  value: PressStyle;
  disabled?: boolean;
  onChange: (value: PressStyle) => void;
}

export function PressStylePicker({ value, disabled = false, onChange }: PressStylePickerProps) {
  const [replayTick, setReplayTick] = useState(0);

  return (
    <fieldset className="sx-mp-grid sx-mp-grid--2 sx-mp-fieldset" aria-label="Saat ditekan">
      {PRESS_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            className={`sx-mp-tile sx-mp-tile--compact${active ? ' on' : ''}`}
            data-motion-effect={opt.id}
            onClick={() => {
              if (disabled) return;
              if (active) setReplayTick((t) => t + 1);
              else onChange(opt.id);
            }}
          >
            <span className="sx-mp-stage sx-mp-stage--press" aria-hidden="true">
              <span
                key={active ? replayTick : 0}
                className={`sx-mp-pill sx-mp-press--${opt.id}`}
              >
                Klik
              </span>
            </span>
            <span className="sx-mp-label">{opt.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}

export interface PressEffectPickerProps {
  value: PressEffect;
  disabled?: boolean;
  onChange: (value: PressEffect) => void;
}

export function PressEffectPicker({ value, disabled = false, onChange }: PressEffectPickerProps) {
  const [replayTick, setReplayTick] = useState(0);

  return (
    <fieldset className="sx-mp-grid sx-mp-grid--3 sx-mp-fieldset" aria-label="Efek tekan">
      {EFFECT_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            className={`sx-mp-tile sx-mp-tile--compact${active ? ' on' : ''}`}
            data-motion-effect={opt.id}
            onClick={() => {
              if (disabled) return;
              if (active) setReplayTick((t) => t + 1);
              else onChange(opt.id);
            }}
          >
            <span className="sx-mp-stage sx-mp-stage--press" aria-hidden="true">
              <span
                key={active ? replayTick : 0}
                className={`sx-mp-pill sx-mp-pressfx--${opt.id}`}
              >
                Klik
              </span>
            </span>
            <span className="sx-mp-label">{opt.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
