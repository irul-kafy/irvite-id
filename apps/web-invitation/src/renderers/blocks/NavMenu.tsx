'use client';

import React, { useContext, useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from './interaction-handlers';
import { NavIconSvg } from './nav-icons';
import { activeBlockAt, navColors, type BlockBand, type NavTheme, type ResolvedNavMenu } from './nav-model';
import { frameSize, PageFrameContext, pageEnd, placeInFrame } from './page-frame';

/** Id of the section under the reading line; null when `live` is off. Recomputed on scroll, at most once a frame. */
function useActiveBlock(order: readonly string[], lastId: string | null, live: boolean): string | null {
  const [active, setActive] = useState<string | null>(null);
  const pageFrame = useContext(PageFrameContext);
  const key = order.join(' ');
  useEffect(() => {
    if (!live) return;
    const ids = key.split(' ');
    let frame = 0;
    const measure = () => {
      frame = 0;
      const bands: BlockBand[] = [];
      for (const id of ids) {
        const node = document.getElementById(`blk-${id}`);
        if (!node) continue;
        bands.push({ id, ...placeInFrame(node.getBoundingClientRect(), pageFrame) });
      }
      const height = frameSize(pageFrame, window)?.height;
      if (height) setActive(activeBlockAt(bands, height, { atBottom: pageEnd(pageFrame, window), lastId }));
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(measure);
    };
    measure();
    const scroller = pageFrame ?? window;
    scroller.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      scroller.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [key, lastId, live, pageFrame]);
  return live ? active : null;
}

export interface NavMenuProps {
  menu: ResolvedNavMenu;
  /** Section ids in page order. */
  order: readonly string[];
  theme: NavTheme;
  fontClass: string;
  hidden: boolean;
  /** Studio outside Coba: a click selects the menu instead of jumping. */
  editing: boolean;
  selected: boolean;
  onSelect?: (shiftKey: boolean) => void;
  onNavigate(blockId: string, trigger: HTMLElement): void;
  children?: React.ReactNode;
}

/** Fixed section menu (Fase D3). Scrolls sideways inside itself when the items do not fit. */
export function NavMenu({ menu, order, theme, fontClass, hidden, editing, selected, onSelect, onNavigate, children }: NavMenuProps) {
  const { el, items } = menu;
  const listRef = useRef<HTMLDivElement>(null);
  const active = useActiveBlock(order, items.length > 0 ? items[items.length - 1].blockId : null, !hidden && !editing);

  // Bring the lit item into view inside the bar; `scrollIntoView` would move the page too.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !item) return;
    list.scrollTo({
      left: item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [active]);

  const colors = navColors(el, theme);
  const classes = ['gt-nav', `gt-nav--${el.navDock ?? 'bottom'}`, `gt-nav--${el.navLayout ?? 'column'}`];
  if (fontClass) classes.push(fontClass);
  if (selected) classes.push('gt-free-el--selected');

  return (
    <nav
      className={classes.join(' ')}
      aria-label="Menu undangan"
      data-element-id={el.id}
      hidden={hidden}
      style={{
        color: colors.text,
        backgroundColor: colors.background,
        fontSize: `${el.navFontSize ?? 12}px`,
        ['--gt-nav-active' as string]: colors.active,
      }}
      onClick={
        onSelect
          ? (e) => {
              e.stopPropagation();
              onSelect(e.shiftKey);
            }
          : undefined
      }
    >
      {items.length === 0 ? (
        <p className="gt-nav__empty">Menu kosong</p>
      ) : (
        <div className="gt-nav__list" ref={listRef}>
          {items.map((item, i) => (
            <button
              key={i}
              type="button"
              className="gt-nav__item"
              aria-label={item.label}
              aria-current={item.blockId === active ? 'true' : undefined}
              onClick={editing ? undefined : (e) => onNavigate(item.blockId, e.currentTarget)}
            >
              {item.icon && <NavIconSvg icon={item.icon} />}
              <span className="gt-nav__label">{item.label}</span>
            </button>
          ))}
        </div>
      )}
      {children}
    </nav>
  );
}
