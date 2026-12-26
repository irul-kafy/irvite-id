import type { ActivityLogsService } from '../activity-logs/activity-logs.service';
import type { ClientSession } from '../client-auth/client-session.guard';
import { recordActivitySafely } from '../common/safe-activity-log';

/** Clients are not users of the admin app, so the log names them in its metadata. */
export function recordClientActivity(
  activityLogs: Pick<ActivityLogsService, 'record'>,
  client: ClientSession,
  eventId: string,
  action: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  return recordActivitySafely(activityLogs, {
    action,
    entityType: 'Event',
    entityId: eventId,
    eventId,
    metadata: {
      ...metadata,
      actorType: 'CLIENT',
      clientAccountId: client.id,
      clientName: client.name,
    },
  });
}
