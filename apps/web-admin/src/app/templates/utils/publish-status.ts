/** Catalog status that makes a template selectable for events (UpdateTemplateDto: AVAILABLE | HIDDEN | ARCHIVED). */
export const TEMPLATE_PUBLISH_STATUS = 'AVAILABLE' as const;

export function withPublishStatus<T extends object>(body: T, publish: boolean): T | (T & { status: typeof TEMPLATE_PUBLISH_STATUS }) {
  return publish ? { ...body, status: TEMPLATE_PUBLISH_STATUS } : body;
}
