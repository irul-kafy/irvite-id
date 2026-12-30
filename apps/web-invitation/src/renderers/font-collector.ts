import { filterDynamicFontKeys } from 'studio/utils/studio-fonts';

interface FontBearingElement {
  fontFamily?: string | null;
  navFontFamily?: string | null;
  widgetStyle?: { fontFamily?: string | null } | null;
}

interface FontBearingConfig {
  typography?: {
    headingFont?: string | null;
    bodyFont?: string | null;
  } | null;
  canvasElements?: readonly FontBearingElement[] | null;
  blocks?: readonly { elements?: readonly FontBearingElement[] | null }[] | null;
}

/** Collect unique non-core Google Font keys actually used by an invitation config. */
export function collectConfigDynamicFontKeys(config: FontBearingConfig | null | undefined): string[] {
  if (!config) return [];
  const collected: (string | undefined | null)[] = [
    config.typography?.headingFont,
    config.typography?.bodyFont,
  ];
  for (const el of config.canvasElements ?? []) {
    collected.push(el.fontFamily, el.navFontFamily, el.widgetStyle?.fontFamily);
  }
  for (const block of config.blocks ?? []) {
    for (const el of block.elements ?? []) {
      collected.push(el.fontFamily, el.navFontFamily, el.widgetStyle?.fontFamily);
    }
  }
  return filterDynamicFontKeys(collected);
}
