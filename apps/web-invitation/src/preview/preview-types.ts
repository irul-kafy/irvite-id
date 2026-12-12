/**
 * Shared types for preview protocol.
 *
 * These mirror TemplateConfigV1 from web-admin/template-studio-model.ts
 * but are kept as a local copy to avoid a package dependency.
 * The shapes MUST remain structurally identical.
 */

export interface ThemeColors {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  textColor: string;
}

export interface Typography {
  headingFont: string;
  bodyFont: string;
}

export interface SectionConfig {
  id: string;
  enabled: boolean;
  order: number;
  variant: string;
}

export interface TemplateConfigV1 {
  version: 1;
  theme: ThemeColors;
  typography: Typography;
  sections: SectionConfig[];
}

// ── Blocks mode (mirror of web-admin studio-blocks.ts) ──

export type AnchorY = 'top' | 'center' | 'bottom';

export type StudioBlockKind =
  | 'cover'
  | 'custom'
  | 'greeting'
  | 'eventDetails'
  | 'countdown'
  | 'gallery'
  | 'location'
  | 'rsvp'
  | 'guestQr'
  | 'gift'
  | 'wishes'
  | 'closing';

export interface BlockHeight {
  mode: 'auto' | 'screen' | 'fixed';
  px?: number;
}

export interface BlockOverlay {
  direction: 'none' | 'bottom' | 'top' | 'left' | 'right' | 'edges' | 'even';
  color: string;
  opacity: number;
  reach: number;
}

export interface BlockBackground {
  type: 'none' | 'color' | 'gradient' | 'image';
  color?: string;
  gradient?: { from: string; to: string; angle: number };
  imageAssetOrder?: number;
  fit?: 'cover' | 'contain' | 'repeat';
  overlay?: BlockOverlay;
}

export type CanvasElementKind =
  | 'text'
  | 'photoFrame'
  | 'button'
  | 'divider'
  | 'ornament'
  | 'widget'
  | 'shape'
  | 'gradientOverlay';

export type CanvasBindingKey =
  | 'none'
  | 'coupleTitle'
  | 'partnerOneName'
  | 'partnerTwoName'
  | 'eventDate'
  | 'eventTime'
  | 'locationName'
  | 'locationAddress'
  | 'guestName'
  | 'introText'
  | 'closingText';

export type CanvasWidgetKey =
  | 'eventDetails'
  | 'countdown'
  | 'gallery'
  | 'rsvp'
  | 'guestQr'
  | 'map'
  | 'rsvpQr'
  | 'gift'
  | 'wishes';

/** Blocks-mode fields of CanvasElement (x, y, width are px in the 390-wide frame). */
export interface CanvasElementBlockFields {
  anchorY?: AnchorY;
  heightPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  stickyTopPx?: number;
  fallbackText?: string;
  shapeKind?: 'rect' | 'circle' | 'arch';
  fillColor?: string;
  gradient?: { from: string; to: string; angle: number };
}

export interface StudioBlock {
  id: string;
  kind: StudioBlockKind;
  label: string;
  hidden?: boolean;
  height: BlockHeight;
  background?: BlockBackground;
  // Elements follow the studio CanvasElement shape (all-optional extras plus
  // CanvasElementBlockFields); the renderer reads the normalized form.
  elements: Array<Record<string, unknown> & CanvasElementBlockFields>;
}
