/** Same shape as PreviewEventData in web-invitation's preview-event-data.ts. */
export interface PreviewEventMedia {
  type: 'PHOTO' | 'VIDEO' | 'AUDIO';
  slot: string;
  order: number;
  blob: Blob;
  rev?: string;
}

export interface PreviewEventData {
  title: string;
  description: string | null;
  eventDate: string;
  locationDetails: string | null;
  content: Record<string, unknown>;
  media: PreviewEventMedia[];
}
