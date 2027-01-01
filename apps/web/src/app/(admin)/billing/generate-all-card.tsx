'use client';

import { billCheckReasons, formatBillingMonth, formatPaiseAsRupees } from '@shreeram/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useSyncExternalStore, useTransition } from 'react';

import { Badge, buttonClass, Card, ErrorText, PrimaryButton, SecondaryButton } from '@/components/ui';
import type { BillToCheck } from '@/lib/data/bills';

import { confirmBillCheckedAction, generateDraftsAction } from './actions';

/** Bills per request: well inside the database's 8-second limit. */
const GROUP = 50;

const bills = (n: number) => (n === 1 ? '1 bill' : `${n} bills`);

const TICKS_CHANGED = 'leave-out-changed';

function onTicksChanged(callback: () => void) {
  window.addEventListener(TICKS_CHANGED, callback);
  return () => window.removeEventListener(TICKS_CHANGED, callback);
}

/** The "Leave out" ticks, kept in this tab while the admin opens a bill and comes back. */
function useLeaveOutTicks(month: string) {
  const key = `leave-out-${month}`;
  const saved = useSyncExternalStore(
    onTicksChanged,
    () => sessionStorage.getItem(key) ?? '',
    () => '',
  );
  function save(billIds: string[]) {
    sessionStorage.setItem(key, billIds.join(','));
    window.dispatchEvent(new Event(TICKS_CHANGED));
  }
  return [saved ? saved.split(',') : [], save] as const;
}

/** Generates all the month's drafts at once, after a look at the unusual ones. */
export function GenerateAllCard({
  month,
  monthOver,
  drafts,
  toCheck,
}: {
  month: string;
  monthOver: boolean;
  drafts: number;
  toCheck: BillToCheck[];
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [ticked, setTicked] = useLeaveOutTicks(month);
  const checkedDialogRef = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState<BillToCheck | null>(null);
  const [confirming, startConfirming] = useTransition();
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [result, setResult] = useState<{ done: number; error: string | null } | null>(null);

  const monthName = formatBillingMonth(month);
  const leaveOut = toCheck.filter((b) => ticked.includes(b.bill_id)).map((b) => b.bill_id);
  const count = drafts - leaveOut.length;

  async function generate() {
    dialogRef.current?.close();
    setResult(null);
    setProgress({ done: 0, of: count });
    let done = 0;
    let error: string | null = null;
    try {
      for (;;) {
        const group = await generateDraftsAction(month, leaveOut, GROUP);
        done += group.count;
        error = group.error;
        if (error || group.count < GROUP) break;
        setProgress({ done, of: Math.max(count, done) });
      }
    } catch {
      error = 'The connection was lost. Press the button again to generate the rest.';
    }
    setProgress(null);
    setResult({ done, error });
    router.refresh();
  }

  function confirmChecked(bill: BillToCheck) {
    checkedDialogRef.current?.close();
    startConfirming(async () => {
      try {
        const { error } = await confirmBillCheckedAction(
          bill.bill_id,
          bill.charges_paise - bill.normal_paise,
        );
        setConfirmError(error);
        if (!error) setTicked(ticked.filter((id) => id !== bill.bill_id));
      } catch {
        setConfirmError('Failed to save. Check the connection and try again.');
      }
    });
  }

  if (drafts === 0 && !progress && !result) return null;

  return (
    <Card className="mb-4 flex flex-col gap-4 md:mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold text-text">
            {monthName} is {monthOver ? 'complete' : 'not over yet'}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {drafts === 0 ? 'No draft bills are left.' : `Draft bills to generate: ${drafts}.`}
            {leaveOut.length > 0 ? ` Left out: ${leaveOut.length}.` : ''}
            {drafts > 0 && !monthOver ? ' It is better to wait until the month ends.' : ''}
          </p>
        </div>
        {drafts > 0 ? (
          <PrimaryButton
            type="button"
            className="max-md:ml-auto"
            disabled={progress !== null || count === 0}
            onClick={() => dialogRef.current?.showModal()}
          >
            {count === drafts ? `Generate all ${bills(count)}` : `Generate ${bills(count)}`}
          </PrimaryButton>
        ) : null}
      </div>

      {progress ? (
        <div role="status" className="text-sm text-text-secondary">
          Generating bills: {progress.done} of {progress.of} done. Keep this page open.
          <progress
            aria-label="Bills generated"
            max={progress.of}
            value={progress.done}
            className="mt-2 block h-2 w-full accent-primary"
          />
        </div>
      ) : null}
      {result && (result.done > 0 || !result.error) ? (
        <p role="status" className="rounded-md bg-success-bg px-3 py-2 text-sm text-success">
          {bills(result.done)} generated. Nothing was sent to customers: open a bill and press
          &quot;Generate and send Bill&quot; to send it on WhatsApp.
        </p>
      ) : null}
      {result?.error ? <ErrorText message={result.error} /> : null}

      {toCheck.length > 0 ? (
        <details open className="border-t border-border pt-4">
          <summary className="text-sm font-semibold text-text">
            Check {bills(toCheck.length)} before you generate
          </summary>
          <p className="mt-2 text-sm text-text-secondary">
            These are more than 10% above or below the customer&apos;s normal month. The other{' '}
            {drafts - toCheck.length} are normal or already checked. Press &quot;No issue&quot; when a
            bill is right, and it leaves this list. Tick &quot;Leave out&quot; to keep a bill as a draft.
          </p>
          {confirmError ? (
            <div className="mt-3">
              <ErrorText message={confirmError} />
            </div>
          ) : null}
          <div className="mt-3 max-h-96 overflow-auto max-md:max-h-[70dvh] rounded-lg border border-border">
            <table className="list-table w-full min-w-[52rem] text-left text-sm">
              <thead className="bg-surface-muted text-xs font-medium text-text-secondary uppercase">
                <tr>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Why</th>
                  <th className="px-3 py-2 text-right">Normal {monthOver ? 'month' : 'so far'}</th>
                  <th className="px-3 py-2 text-right">This month</th>
                  <th className="px-3 py-2">Leave out</th>
                  <th className="px-3 py-2">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {toCheck.map((b) => (
                  <tr key={b.bill_id} className="list-card-flex">
                    <td className="px-3 py-2 font-medium text-text">{b.full_name}</td>
                    <td className="px-3 py-2 max-md:order-2 max-md:basis-full">
                      <div className="flex flex-wrap gap-1">
                        {billCheckReasons(b).map((reason) => (
                          <Badge key={reason} label={reason} tone="warning" />
                        ))}
                      </div>
                    </td>
                    <td
                      data-label={`Normal ${monthOver ? 'month' : 'so far'}`}
                      className="px-3 py-2 text-right text-text-secondary tabular-nums"
                    >
                      {formatPaiseAsRupees(b.normal_paise)}
                    </td>
                    <td className="px-3 py-2 list-card-amount text-right text-text tabular-nums max-md:order-1 max-md:font-semibold">
                      {formatPaiseAsRupees(b.charges_paise)}
                    </td>
                    <td className="px-3 py-2 max-md:order-11 max-md:shrink-0 max-md:grow">
                      <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap text-text max-md:min-h-11">
                        <input
                          type="checkbox"
                          aria-label={`Leave out ${b.full_name}`}
                          className="size-4 accent-primary"
                          disabled={progress !== null}
                          checked={ticked.includes(b.bill_id)}
                          onChange={(e) =>
                            setTicked(
                              e.target.checked
                                ? [...ticked, b.bill_id]
                                : ticked.filter((id) => id !== b.bill_id),
                            )
                          }
                        />
                        Leave out
                      </label>
                    </td>
                    <td className="px-3 py-2 text-right max-md:order-12">
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/billing/${b.bill_id}`}
                          aria-label={`View the bill of ${b.full_name}`}
                          className={buttonClass('info')}
                        >
                          View
                        </Link>
                        <PrimaryButton
                          type="button"
                          aria-label={`No issue with the bill of ${b.full_name}`}
                          disabled={confirming || progress !== null}
                          onClick={() => {
                            setAsking(b);
                            checkedDialogRef.current?.showModal();
                          }}
                        >
                          No issue
                        </PrimaryButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}

      <dialog
        ref={checkedDialogRef}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
      >
        {asking ? (
          <div className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">No issue with the bill of {asking.full_name}?</h2>
            <p className="text-sm text-text-secondary">
              This month: {formatPaiseAsRupees(asking.charges_paise)}. Normal{' '}
              {monthOver ? 'month' : 'so far'}: {formatPaiseAsRupees(asking.normal_paise)}.
            </p>
            <p className="text-sm text-text-secondary">
              The customer leaves this list, and the bill is generated with the others. It comes back
              only if something new changes on the bill.
            </p>
            <div className="flex flex-wrap justify-end gap-3">
              <SecondaryButton type="button" onClick={() => checkedDialogRef.current?.close()}>
                Cancel
              </SecondaryButton>
              <PrimaryButton type="button" onClick={() => confirmChecked(asking)}>
                Yes, no issue
              </PrimaryButton>
            </div>
          </div>
        ) : null}
      </dialog>

      <dialog
        ref={dialogRef}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">
            Generate {bills(count)} for {monthName}?
          </h2>
          <p className="text-sm text-text-secondary">
            Their amounts are brought up to date. Nothing is sent to customers.
            {leaveOut.length > 0 ? ` Left out, kept as drafts: ${leaveOut.length}.` : ''}
          </p>
          {monthOver ? null : (
            <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
              {monthName} is not over yet, so these bills charge only up to today. Each one has to be
              generated again after the month ends.
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <SecondaryButton type="button" onClick={() => dialogRef.current?.close()}>
              Cancel
            </SecondaryButton>
            <PrimaryButton type="button" onClick={generate}>
              Yes, generate bills
            </PrimaryButton>
          </div>
        </div>
      </dialog>
    </Card>
  );
}
