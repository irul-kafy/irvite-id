import { Inter, Playfair_Display, Lora, Montserrat } from 'next/font/google';
import { STUDIO_FONTS, dynamicFontClassName } from 'studio/utils/studio-fonts';

export { collectConfigDynamicFontKeys } from './font-collector';

const inter = Inter({ subsets: ['latin'], display: 'swap' });
const playfair = Playfair_Display({ subsets: ['latin'], display: 'swap' });
const lora = Lora({ subsets: ['latin'], display: 'swap' });
const montserrat = Montserrat({ subsets: ['latin'], display: 'swap' });

const CORE_FONT_CLASSES: Record<string, string> = {
  INTER: inter.className,
  PLAYFAIR_DISPLAY: playfair.className,
  LORA: lora.className,
  MONTSERRAT: montserrat.className,
};

export const FONT_MAP: Record<string, string> = Object.fromEntries(
  STUDIO_FONTS.map((font) => [
    font.key,
    CORE_FONT_CLASSES[font.key] ?? dynamicFontClassName(font.key),
  ]),
);
