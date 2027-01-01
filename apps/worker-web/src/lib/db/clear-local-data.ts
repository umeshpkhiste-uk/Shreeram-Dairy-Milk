import { db } from './db';
import { listUnsentOutboxItems } from './outbox-repo';

/**
 * Wipes every locally-cached/queued table, so a second account signing in on
 * the same device never sees a previous worker's cached customers, deliveries,
 * or outbox — see docs/security-review.md, "Local data retention and logout
 * behaviour".
 */
export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
}

/**
 * For a deactivated worker or an ended sign-in: removes the customers and their deliveries.
 * Marks not sent yet stay (they hold ids, no names), so they can go out after the next sign-in.
 */
export async function clearCustomerData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    const unsent = new Set((await listUnsentOutboxItems()).map((item) => item.delivery_id));
    await db.local_deliveries.filter((d) => !unsent.has(d.delivery_id)).delete();
    await db.cached_customers.clear();
    await db.counted_days.clear();
    // So the next sign-in reads everything again at once.
    await db.sync_meta.delete('lastSyncedAt');
  });
}
