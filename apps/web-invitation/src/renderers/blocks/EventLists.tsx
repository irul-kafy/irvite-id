import React from 'react';
import type { ScheduleItem, StoryItem } from './event-lists';
import './event-lists.css';

/** Shown in the studio, never to guests, where the couple's data is still empty. */
export const EMPTY_DATA_LABEL = 'Belum diisi';

export interface ListColors {
  /** Title above the cards, on the page. */
  heading: string;
  /** Year and date inside a card. */
  ink: string;
  text: string;
  border: string;
}

interface ListProps {
  colors: ListColors;
  headingFontClass: string;
}

function ListSection({ title, colors, headingFontClass, children }: ListProps & { title: string; children: React.ReactNode }) {
  return (
    <section className="gt-list">
      <h2 className={`gt-section-title ${headingFontClass}`} style={{ color: colors.heading }}>
        {title}
      </h2>
      <ol className="gt-list__items">{children}</ol>
    </section>
  );
}

/** "Cerita": the couple's story, oldest first as they wrote it. */
export function StoryList({ items, ...props }: ListProps & { items: StoryItem[] }) {
  const { colors, headingFontClass } = props;
  return (
    <ListSection title="Cerita Kami" {...props}>
      {items.map((item, i) => (
        <li key={i} className="gt-list__card" style={{ borderColor: colors.border, color: colors.text }}>
          {item.year && <p className="gt-list__eyebrow" style={{ color: colors.ink }}>{item.year}</p>}
          {item.title && <h3 className={`gt-list__title ${headingFontClass}`}>{item.title}</h3>}
          {item.description && <p className="gt-list__text">{item.description}</p>}
        </li>
      ))}
    </ListSection>
  );
}

/** "Susunan acara": every ceremony with its time and place. */
export function ScheduleList({ items, linksLive, ...props }: ListProps & { items: ScheduleItem[]; linksLive: boolean }) {
  const { colors, headingFontClass } = props;
  return (
    <ListSection title="Susunan Acara" {...props}>
      {items.map((item, i) => (
        <li key={i} className="gt-list__card" style={{ borderColor: colors.border, color: colors.text }}>
          {item.title && <h3 className={`gt-list__title ${headingFontClass}`}>{item.title}</h3>}
          {item.date && <p className="gt-list__eyebrow" style={{ color: colors.ink }}>{item.date}</p>}
          {item.time && <p className="gt-list__eyebrow" style={{ color: colors.ink }}>{item.time}</p>}
          {item.venue && <p className="gt-list__place">{item.venue}</p>}
          {item.address && <p className="gt-list__text">{item.address}</p>}
          {item.mapsUrl &&
            (linksLive ? (
              <a
                className="gt-list__link"
                style={{ color: colors.ink }}
                href={item.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Buka peta ${item.venue || item.title}`}
              >
                Buka peta
              </a>
            ) : (
              <span className="gt-list__link" style={{ color: colors.ink }}>
                Buka peta
              </span>
            ))}
        </li>
      ))}
    </ListSection>
  );
}

/** Stand-in for a data widget without data, so it can still be seen and selected in the studio. */
export function EmptyWidget({ title, color, headingFontClass }: { title: string; color: string; headingFontClass: string }) {
  return (
    <section className="gt-list">
      <h2 className={`gt-section-title ${headingFontClass}`} style={{ color }}>
        {title}
      </h2>
      <p className="gt-empty-data gt-empty-data--box">{EMPTY_DATA_LABEL}</p>
    </section>
  );
}
