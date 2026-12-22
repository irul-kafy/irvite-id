import { Logger } from '@nestjs/common';
import type {
  ActivityLogsService,
  RecordActivityLogParams,
} from '../activity-logs/activity-logs.service';

const logger = new Logger('ActivityLog');

/**
 * Awaits an audit log write so it completes before the (serverless) response
 * ends, but never lets a logging failure break the request.
 */
export async function recordActivitySafely(
  activityLogs: Pick<ActivityLogsService, 'record'> | undefined,
  params: RecordActivityLogParams,
): Promise<void> {
  if (!activityLogs) return;
  try {
    await activityLogs.record(params);
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : String(err);
    logger.warn(`Failed to record activity log ${params.action}: ${reason}`);
  }
}
