import type { Database } from '../../types/database';
import { formatDate } from '../date';

type BillToCheck = Database['public']['Functions']['bills_to_check']['Returns'][number];

const days = (n: number) => (n === 1 ? '1 day' : `${n} days`);

/** Why a bill differs from the customer's normal month, in words for the admin. */
export function billCheckReasons(
  bill: Pick<
    BillToCheck,
    'started_on' | 'not_delivered_days' | 'extra_days' | 'less_days' | 'inactive'
  >,
): string[] {
  const reasons = [
    bill.inactive && 'Customer is inactive',
    bill.started_on && `Starts on ${formatDate(bill.started_on)}`,
    bill.not_delivered_days > 0 && `${days(bill.not_delivered_days)} not delivered`,
    bill.extra_days > 0 && `Extra on ${days(bill.extra_days)}`,
    bill.less_days > 0 && `Less on ${days(bill.less_days)}`,
  ].filter((reason): reason is string => Boolean(reason));
  return reasons.length > 0 ? reasons : ['Item, quantity or price changed'];
}
