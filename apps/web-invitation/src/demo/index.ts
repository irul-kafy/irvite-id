import type { RendererData } from '../renderers/registry';
import { SEKAR_KEDATON_DEMO_FIXTURE } from './fixtures/sekar-kedaton.fixture';
import { OPALINE_NOCTURNE_DEMO_FIXTURE } from './fixtures/opaline-nocturne.fixture';
import { AETHERIA_DEMO_FIXTURE } from './fixtures/aetheria.fixture';
import { RANAH_CINTA_DEMO_FIXTURE } from './fixtures/ranah-cinta.fixture';
import { SWARGA_DEWATA_DEMO_FIXTURE } from './fixtures/swarga-dewata.fixture';
import { ROYAL_VELVET_DEMO_FIXTURE } from './fixtures/royal-velvet.fixture';
import { sampleEventDay } from '../utils/sample-event-day';

export {
  SEKAR_KEDATON_DEMO_FIXTURE,
  OPALINE_NOCTURNE_DEMO_FIXTURE,
  AETHERIA_DEMO_FIXTURE,
  RANAH_CINTA_DEMO_FIXTURE,
  SWARGA_DEWATA_DEMO_FIXTURE,
  ROYAL_VELVET_DEMO_FIXTURE,
};

const FIXTURES_BY_THEME_CODE: Record<string, RendererData> = {
  SEKAR_KEDATON: SEKAR_KEDATON_DEMO_FIXTURE,
  OPALINE_NOCTURNE: OPALINE_NOCTURNE_DEMO_FIXTURE,
  AETHERIA: AETHERIA_DEMO_FIXTURE,
  RANAH_CINTA: RANAH_CINTA_DEMO_FIXTURE,
  SWARGA_DEWATA: SWARGA_DEWATA_DEMO_FIXTURE,
  ROYAL_VELVET: ROYAL_VELVET_DEMO_FIXTURE,
  ROYAL_BAROQUE: ROYAL_VELVET_DEMO_FIXTURE,
  CLASSIC_ELEGANCE: ROYAL_VELVET_DEMO_FIXTURE,
  CLASSIC: ROYAL_VELVET_DEMO_FIXTURE,
};

/** The fixture with its wedding moved to `day`: same times, and the same year in its story. */
function onSampleDay(fixture: RendererData, day: string): RendererData {
  const designed = fixture.event.eventDate.slice(0, 10);
  const move = (value: unknown) =>
    typeof value === 'string' && value.startsWith(designed) ? day + value.slice(10) : value;
  const rows = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : []);
  const content = fixture.event.content as Record<string, unknown>;
  return {
    ...fixture,
    event: {
      ...fixture.event,
      eventDate: day + fixture.event.eventDate.slice(10),
      content: {
        ...content,
        ceremonies: rows(content.ceremonies).map((row) => ({
          ...row,
          startDateTime: move(row.startDateTime),
          endDateTime: move(row.endDateTime),
        })),
        story: rows(content.story).map((row) =>
          row.year === designed.slice(0, 4) ? { ...row, year: day.slice(0, 4) } : row,
        ),
      },
    },
  };
}

/**
 * Returns the demo fixture for a given themeCode, with its wedding on a day still to come.
 * Server only: see sampleEventDay.
 * Returns undefined if themeCode is not an approved demo theme.
 */
export function getDemoFixture(
  themeCode: string | null | undefined
): RendererData | undefined {
  if (!themeCode || typeof themeCode !== 'string') return undefined;
  const upper = themeCode.trim().toUpperCase();
  const fixture = FIXTURES_BY_THEME_CODE[upper];
  return fixture && onSampleDay(fixture, sampleEventDay());
}
