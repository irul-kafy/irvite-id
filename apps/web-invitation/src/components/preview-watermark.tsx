import React from 'react';

export type WatermarkContext =
  | { kind: 'owner-preview'; isActivated: boolean }
  | { kind: 'demo'; adminMode: boolean }
  | { kind: 'guest' };

export function shouldShowPreviewWatermark(context: WatermarkContext): boolean {
  if (context.kind === 'guest') return false;
  if (context.kind === 'demo') return !context.adminMode;
  return !context.isActivated;
}

const WATERMARK_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="130" viewBox="0 0 180 130">',
  '<g transform="rotate(-24 90 65)">',
  '<text x="90" y="65" text-anchor="middle" dominant-baseline="middle" ',
  'font-family="Georgia, serif" font-size="14" font-weight="600" letter-spacing="3.5" ',
  'fill="rgba(255,255,255,0.22)" stroke="rgba(18,30,24,0.2)" stroke-width="0.9" paint-order="stroke">IRVITE</text>',
  '</g>',
  '</svg>',
].join('');

const WATERMARK_TILE = `url("data:image/svg+xml,${encodeURIComponent(WATERMARK_SVG)}")`;

export interface PreviewWatermarkProps {
  show: boolean;
  variant?: 'absolute' | 'fixed';
  note?: string;
  dataPortalActive?: boolean;
}

/**
 * Non-blocking diagonal IRVITE watermark for demo previews and unpaid invitations.
 * Never intercepts pointer events or scrolling.
 */
export function PreviewWatermark({
  show,
  variant = 'absolute',
  note,
  dataPortalActive = false,
}: PreviewWatermarkProps) {
  if (!show) return null;

  return (
    <div
      data-preview-watermark="true"
      data-portal-watermark={dataPortalActive ? 'active' : undefined}
      aria-hidden="true"
      style={{
        position: variant === 'fixed' ? 'fixed' : 'absolute',
        inset: 0,
        zIndex: variant === 'fixed' ? 9000 : 25,
        pointerEvents: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
        backgroundImage: WATERMARK_TILE,
        backgroundRepeat: 'repeat',
        backgroundSize: '180px 130px',
        transform: 'translateZ(0)',
        contain: 'layout style paint',
      }}
    >
      <span
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          border: 0,
        }}
      >
        IRVITE
      </span>
      {note ? (
        <div
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            margin: '0 auto',
            width: 'fit-content',
            maxWidth: 260,
            // Above the menus of the designs, which end up to 82px from the bottom edge.
            bottom: 'calc(88px + env(safe-area-inset-bottom, 0px))',
            padding: '6px 16px',
            borderRadius: 999,
            background: 'rgba(15, 31, 24, 0.78)',
            border: '1px solid rgba(235, 213, 167, 0.32)',
            color: '#f5efe3',
            fontFamily: "'DM Sans', system-ui, -apple-system, sans-serif",
            fontSize: '0.72rem',
            fontWeight: 500,
            lineHeight: 1.35,
            textAlign: 'center',
            whiteSpace: 'normal',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.25)',
            pointerEvents: 'none',
          }}
        >
          {note}
        </div>
      ) : null}
    </div>
  );
}
