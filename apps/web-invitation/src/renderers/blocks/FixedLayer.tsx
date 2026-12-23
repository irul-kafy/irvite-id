'use client';

import React from 'react';
import type { MusicDock } from '../../preview/preview-types';
import type { NormalizedBlockElement } from '../../utils/config-normalizer';
import { NavMenu, type NavMenuProps } from './NavMenu';
import type { ResolvedNavMenu } from './nav-model';

const CORNERS: readonly Exclude<MusicDock, 'inline'>[] = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];

export interface DockedToggle {
  el: NormalizedBlockElement;
  /** Placed on the cover: already shown while the cover is closed. */
  fromCover: boolean;
  content: React.ReactNode;
}

export interface FixedLayerProps extends Pick<NavMenuProps, 'order' | 'theme' | 'fontClass' | 'editing'> {
  menu: ResolvedNavMenu | null;
  toggles: readonly DockedToggle[];
  /**
   * `cover`: the music buttons placed on the cover, drawn inside its dialog so screen readers reach them.
   * `page`: everything else. `all`: one layer (cover open, or the studio).
   */
  part?: 'all' | 'cover' | 'page';
  coverClosed: boolean;
  popupOpen: boolean;
  selectedIds: ReadonlySet<string>;
  hiddenElementIds?: ReadonlySet<string>;
  onSelectLayer?: (id: string, opts: { shiftKey: boolean }) => void;
  onNavigate(el: NormalizedBlockElement, blockId: string, trigger: HTMLElement): void;
  /** Studio badge of a `startHidden` element. */
  startHiddenBadge: React.ReactNode;
}

/**
 * Menu and docked music buttons (Fase D3). They cannot live in their block: block boxes zoom, transform and
 * clip, which breaks `position: fixed`. A sibling of `<main>`, so an open popup makes it inert like the page.
 */
export function FixedLayer({
  menu,
  toggles: allToggles,
  part = 'all',
  coverClosed,
  popupOpen,
  selectedIds,
  hiddenElementIds,
  onSelectLayer,
  onNavigate,
  startHiddenBadge,
  order,
  theme,
  fontClass,
  editing,
}: FixedLayerProps) {
  const toggles = part === 'all' ? allToggles : allToggles.filter((t) => t.fromCover === (part === 'cover'));
  const showMenu = menu !== null && part !== 'cover';
  if (!showMenu && toggles.length === 0) return null;
  // The studio can select an element from its layer list while the cover is in focus: show it then.
  const isHidden = (el: NormalizedBlockElement, onCover: boolean) =>
    Boolean(hiddenElementIds?.has(el.id)) || (coverClosed && !onCover && !(editing && selectedIds.has(el.id)));
  const badge = (el: NormalizedBlockElement) => (editing && el.startHidden ? startHiddenBadge : null);
  const classes = ['gt-fixed-layer'];
  if (coverClosed) classes.push('gt-fixed-layer--over-cover');
  if (menu) classes.push(`gt-fixed-layer--nav-${menu.el.navDock ?? 'bottom'}`);

  return (
    <div className={classes.join(' ')} hidden={popupOpen}>
      {CORNERS.map((corner) => {
        const docked = toggles.filter((t) => t.el.musicDock === corner);
        if (docked.length === 0) return null;
        return (
          <div key={corner} className={`gt-dock gt-dock--${corner}`}>
            {docked.map(({ el, fromCover, content }) => (
              <div
                key={el.id}
                className={`gt-dock__item${selectedIds.has(el.id) ? ' gt-free-el--selected' : ''}`}
                data-element-id={el.id}
                hidden={isHidden(el, fromCover)}
                style={{ width: `${el.width}px`, opacity: el.opacity }}
                onClick={
                  editing && onSelectLayer
                    ? (e) => {
                        e.stopPropagation();
                        onSelectLayer(el.id, { shiftKey: e.shiftKey });
                      }
                    : undefined
                }
              >
                {content}
                {badge(el)}
              </div>
            ))}
          </div>
        );
      })}
      {showMenu && (
        <NavMenu
          menu={menu}
          order={order}
          theme={theme}
          fontClass={fontClass}
          editing={editing}
          hidden={isHidden(menu.el, false)}
          selected={selectedIds.has(menu.el.id)}
          onSelect={editing && onSelectLayer ? (shiftKey) => onSelectLayer(menu.el.id, { shiftKey }) : undefined}
          onNavigate={(blockId, trigger) => onNavigate(menu.el, blockId, trigger)}
        >
          {badge(menu.el)}
        </NavMenu>
      )}
    </div>
  );
}
