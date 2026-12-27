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
  '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="150" viewBox="0 0 220 150">',
  '<g transform="rotate(-24 110 75)">',
  '<text x="110" y="75" text-anchor="middle" dominant-baseline="middle" ',
  'font-family="Georgia, serif" font-size="24" font-weight="600" letter-spacing="6" ',
  'fill="rgba(255,255,255,0.28)" stroke="rgba(18,30,24,0.28)" stroke-width="1.4" paint-order="stroke">IRVITE</text>',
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
        backgroundSize: '220px 150px',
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
            left: '50%',
            bottom: 14,
            transform: 'translateX(-50%)',
            maxWidth: 'calc(100% - 24px)',
            padding: '6px 14px',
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
