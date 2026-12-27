export interface StudioFontInfo {
  className: string;
  label: string;
  family: string;
}

export type StudioFontMap = Record<string, StudioFontInfo>;

export const DEFAULT_STUDIO_FONT_MAP: StudioFontMap = {
  INTER: { className: '', label: 'Inter', family: "'Inter', system-ui, sans-serif" },
  PLAYFAIR_DISPLAY: { className: '', label: 'Playfair Display', family: "'Playfair Display', Georgia, serif" },
  LORA: { className: '', label: 'Lora', family: "'Lora', Georgia, serif" },
  MONTSERRAT: { className: '', label: 'Montserrat', family: "'Montserrat', system-ui, sans-serif" },
};
