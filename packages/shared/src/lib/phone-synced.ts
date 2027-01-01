import { todayInBusinessTimezone } from './date';

/** Whether a worker's phone has today's data: it synced today, and after the admin's last "Sync now". */
export function phoneSynced(
  sync: { synced_at: string; sync_request: string | null } | undefined,
  requestedAt: string | null,
  now = new Date(),
): boolean {
  if (!sync) return false;
  if (todayInBusinessTimezone(new Date(sync.synced_at)) !== todayInBusinessTimezone(now)) return false;
  return (
    !requestedAt || (!!sync.sync_request && Date.parse(sync.sync_request) >= Date.parse(requestedAt))
  );
}
