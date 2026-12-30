'use client';

import React from 'react';
import type { Typography } from '../utils/template-studio-model';
import { DEFAULT_STUDIO_FONT_MAP, type StudioFontMap } from '../utils/studio-fonts';
import { FontPicker } from './studio/font-picker';

interface TypographyControlsProps {
  typography: Typography;
  onChange: (field: 'headingFont' | 'bodyFont', value: string) => void;
  disabled?: boolean;
  fontMap?: StudioFontMap;
}

interface FontSectionConfig {
  field: 'headingFont' | 'bodyFont';
  title: string;
  description: string;
  sampleText: string;
  specimenSize: string;
}

const FONT_SECTIONS: FontSectionConfig[] = [
  {
    field: 'headingFont',
    title: 'Font Judul',
    description: 'Dipakai untuk nama mempelai, judul bagian, dan sapaan utama',
    sampleText: 'The Wedding of Sarah & James',
    specimenSize: '1.1rem',
  },
  {
    field: 'bodyFont',
    title: 'Font Isi',
    description: 'Dipakai untuk rincian acara, lokasi, dan keterangan RSVP',
    sampleText: 'Kami mengundang Anda merayakan hari bahagia kami',
    specimenSize: '0.875rem',
  },
];

export function TypographyControls({
  typography,
  onChange,
  disabled = false,
  fontMap = DEFAULT_STUDIO_FONT_MAP,
}: TypographyControlsProps) {
  return (
    <div className="typography-controls-group">
      {FONT_SECTIONS.map(({ field, title, description, sampleText, specimenSize }) => {
        const currentVal = typography[field];
        const id = `studio-typography-${field}`;

        return (
          <div key={field} className="studio-field" style={{ marginBottom: 'var(--admin-space-xl)' }}>
            <label className="studio-label" htmlFor={id}>
              {title}
            </label>
            <p
              style={{
                fontSize: 'var(--admin-font-size-xs)',
                color: 'var(--admin-text-secondary)',
                margin: '0 0 var(--admin-space-sm) 0',
              }}
            >
              {description}
            </p>
            <FontPicker
              id={id}
              label={title}
              value={currentVal}
              disabled={disabled}
              fontMap={fontMap}
              specimenText={sampleText}
              specimenSize={specimenSize}
              onChange={(next) => onChange(field, next)}
            />
          </div>
        );
      })}
    </div>
  );
}
