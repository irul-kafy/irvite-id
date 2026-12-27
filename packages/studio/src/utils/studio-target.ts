/** What the studio edits: a catalog template, or the design of one event. */
export type StudioTarget =
  | { kind: 'template'; templateId?: string }
  | { kind: 'event'; eventId: string; apiPrefix?: string };

export interface StudioEndpoints {
  tickets: string;
  /** Where files are stored right away; null while the template itself is not saved yet. */
  assets: string | null;
  assetFile(id: string): string;
  /** Extra fields of a ticket request. */
  ticketFields: Record<string, string>;
  /** Owner of an upload ticket: a ticket of one owner is never reused for another. */
  scope: string;
}

/** One rule for "no template" (package scope): undefined, empty or blank all mean none. */
export function normalizeTemplateId(templateId: string | undefined): string | undefined {
  const trimmed = templateId?.trim();
  return trimmed ? trimmed : undefined;
}

export const templateAssetFile = (id: string) => `/api/template-assets/${encodeURIComponent(id)}`;

export function studioEndpoints(target: StudioTarget): StudioEndpoints {
  if (target.kind === 'event') {
    const prefix = (target.apiPrefix ?? '/api/events').replace(/\/+$/, '');
    const base = `${prefix}/${encodeURIComponent(target.eventId)}/design`;
    return {
      tickets: `${base}/uploads/tickets`,
      assets: `${base}/assets`,
      assetFile: (id) => `${base}/assets/${encodeURIComponent(id)}/file`,
      ticketFields: {},
      scope: `event:${target.eventId}`,
    };
  }
  const templateId = normalizeTemplateId(target.templateId);
  return {
    tickets: '/api/templates/uploads/tickets',
    assets: templateId ? `/api/templates/${encodeURIComponent(templateId)}/assets` : null,
    assetFile: templateAssetFile,
    ticketFields: templateId ? { templateId } : {},
    scope: templateId ?? 'package',
  };
}
