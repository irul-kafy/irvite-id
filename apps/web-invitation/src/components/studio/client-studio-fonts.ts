import { Inter, Lora, Montserrat, Playfair_Display } from 'next/font/google';
import { buildStudioFontMap, type StudioFontMap } from 'studio';

const inter = Inter({ subsets: ['latin'], display: 'swap' });
const playfairDisplay = Playfair_Display({ subsets: ['latin'], display: 'swap' });
const lora = Lora({ subsets: ['latin'], display: 'swap' });
const montserrat = Montserrat({ subsets: ['latin'], display: 'swap' });

export const CLIENT_STUDIO_FONT_MAP: StudioFontMap = buildStudioFontMap({
  INTER: { className: inter.className, label: 'Inter', family: inter.style.fontFamily },
  PLAYFAIR_DISPLAY: { className: playfairDisplay.className, label: 'Playfair Display', family: playfairDisplay.style.fontFamily },
  LORA: { className: lora.className, label: 'Lora', family: lora.style.fontFamily },
  MONTSERRAT: { className: montserrat.className, label: 'Montserrat', family: montserrat.style.fontFamily },
});
