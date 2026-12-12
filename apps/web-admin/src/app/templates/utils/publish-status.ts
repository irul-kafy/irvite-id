/** Catalog status that makes a template selectable for events (UpdateTemplateDto: AVAILABLE | HIDDEN | ARCHIVED). */
export const TEMPLATE_PUBLISH_STATUS = 'AVAILABLE' as const;

export function withPublishStatus<T extends object>(body: T, publish: boolean): T | (T & { status: typeof TEMPLATE_PUBLISH_STATUS }) {
  return publish ? { ...body, status: TEMPLATE_PUBLISH_STATUS } : body;
}

/** What the create path must do after the package POST: just finish, publish, or fail (no id to publish). */
export function createPublishOutcome(args: {
  publishRequested: boolean;
  isSuperAdmin: boolean;
  createdId: string | undefined;
}): 'saved' | 'publish' | 'missing-id' {
  if (!args.publishRequested || !args.isSuperAdmin) return 'saved';
  return args.createdId ? 'publish' : 'missing-id';
}
