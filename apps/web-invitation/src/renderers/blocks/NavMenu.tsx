'use client';

import React, { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from './interaction-handlers';
import { NavIconSvg } from './nav-icons';
import { mostVisibleBlock, navColors, type NavTheme, type ResolvedNavMenu } from './nav-model';

const VISIBILITY_THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

/** Id of the section that fills most of the screen; null when `live` is off or observers are not supported. */
function useActiveBlock(order: readonly string[], live: boolean): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = order.join(' ');
  useEffect(() => {
    if (!live || typeof IntersectionObserver === 'undefined') return;
    const ids = key.split(' ');
    const visiblePx = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-block-id');
          if (id) visiblePx.set(id, entry.isIntersecting ? entry.intersectionRect.height : 0);
        }
        setActive(mostVisibleBlock(visiblePx, ids));
      },
      { threshold: VISIBILITY_THRESHOLDS },
    );
    for (const id of ids) {
      const node = document.getElementById(`blk-${id}`);
      if (node) observer.observe(node);
    }
    return () => observer.disconnect();
  }, [key, live]);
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
  const active = useActiveBlock(order, !hidden && !editing);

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
