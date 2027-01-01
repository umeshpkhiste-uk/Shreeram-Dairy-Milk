# Monthly billing, payments and PDF reports (Stage 5)

> The mobile app was removed on 2026-11-25. Where this page describes mobile screens, files or
> commands, it is a record of how that stage was built; the billing policy and RPCs still hold
> on the admin website.

## Billing policy

The checklist leaves several decisions to the implementation. Here's what this app does, and
why:

- **Fixed daily delivery (owner decision, 2026-11-25; replaces "only recorded deliveries").** Every
  day from the customer's start date to today is charged at the fixed quantity of each product. Today
  counts from 9 AM India time (owner decision, 2026-12-29; `_delivered_through`), a worker's record at
  once. Nothing is written for such a day. At 9 AM the `count-daily-bills` job (pg_cron,
  `_count_daily_bills`) creates this month's missing drafts and brings every draft up to date;
  generated bills are left as sent. A
  `completed`/`partial` record replaces the fixed quantity; a `missed` record is not charged; a
  `skipped` record (customer informed) clears the whole day, also for a product added later. Days
  the customer was inactive are not charged. An unrecorded day uses the products and
  quantity from `customer_products_history` (a change has a start date, in the past or the future),
  and the status and default price that held on that day, read back from `audit_logs` (`_row_on`).
  A delivered day follows a quantity change that was entered after it was recorded. The bill shows
  one line per product, rate and daily quantity, with its dates once any of them changed.
- **Sync now** on the admin Dashboard (`admin_sync_now`) runs the same count at once and sets
  `business_settings.worker_sync_requested_at`; an open worker app looks for it every minute and syncs.
- **One button: "Generate and send Bill".** `generate_bill` brings the bill up to today and
  finalizes it, then the browser opens WhatsApp with the bill as text and a link to it. It can be
  run again (e.g. on the 25th and at month end): same bill number, new numbers. Generating or
  creating a bill first completes the customer's earlier bills, so days after a mid-month bill are
  carried over, not lost. An earlier
  bill can be generated again as well. There are no Recalculate, Finalize, Mark as sent or Void
  buttons; only `void_bill` still exists in the database. Opening WhatsApp is not recorded as "sent".
- **All bills of a month in one click, with a check first** (owner decision, 2026-12-29). The Billing
  page generates every draft of the month in groups of 50 (`generate_all_drafts(p_month, p_leave_out,
  p_limit)`; one request may take 8 seconds). Before that it lists the drafts more than 10% above or
  below the customer's normal month, meaning today's items, quantity and price for every delivery day
  (`bills_to_check`), with the reason; the admin can leave any of them out as a draft. "No issue"
  takes a checked bill off the list (`bill_checks`) until its difference from normal changes. Nothing is sent.
- **The previous balance is never a snapshot (money audit, 2026-11-26).** After every payment, undo,
  adjustment, generate, create, cancel or void, `_recompute_customer_bill_statuses` sets each bill's
  previous balance to the earlier non-voided bills' charges less their payments. An unpaid earlier
  bill says which newer bill already includes it and shows no UPI link.
- **A customer's "Amount due" grows every day at 9 AM** (owner decision, 2026-12-29; `customer_list`):
  every bill's balance, drafts included, plus this month's delivered days that are on no bill yet,
  such as those after a bill was generated early. The generated bill itself stays as sent.
- **A customer who starts mid-month is charged from the start date only.** Correcting the start date
  updates draft bills at once; a generated bill is flagged to be generated again.
- **A finished month with charges and no bill** is in no balance: it shows on the bill page and in
  Notifications (`list_unbilled_months`).
- **A rate set with an earlier start date** also counts for recorded days; a generated bill that it,
  a delivery record, a new start date or a product change makes wrong is flagged.
- **The customer's link is `/bill/<bill id>`,** readable without signing in through
  `get_bill_document` (drafts and voided bills are not). The random id is the only key: anyone with
  the link can see that one bill.
- **A delivery can be billed at most once, ever.** `bill_items` has a unique index on
  `delivery_id` scoped to non-voided items (`bill_items.voided`, flipped by `void_bill`) — a
  mechanical guarantee against double-charging, not just a period-math assumption.
- **Where to pay** on the bill ("Pay to", "UPI ID") is the contact phone and UPI ID from Settings;
  the block is left out while both are empty.
- **"I have paid" (`payment_claims`)** on the customer's bill page takes the amount and 12-digit UPI
  transaction number without signing in. It is only what the customer says: it shows in the Inbox
  and on the admin's bill, and becomes a payment when the admin clicks Payment received
  (`resolve_payment_claim`). One waiting claim per bill; a transaction number already recorded on
  another bill, or a bill already paid, is refused.
- **Payments are recorded against a specific bill**, never a general customer wallet. A
  customer's "previous outstanding balance" for their *next* bill is computed each
  time it is created or generated, as `sum over their prior non-voided bills of (own charges + adjustments
  − payments received)` — own charges, not `total_payable`, which already carries the earlier
  balance and would count it twice. Simpler and more auditable than a separate running ledger.
- **Bill status is derived**, except for the two explicit actions `finalize_bill`/`void_bill`:
  `draft` until finalized; after finalization, `finalized`/`partially_paid`/`paid` recomputed by
  `record_payment`/`void_payment`/`add_bill_adjustment` (and finalize/void/cancel) from
  `sum(payments) vs total_payable`; a bill is also `paid` once the customer owes nothing up to it
  or a later finalized bill (e.g. the latest bill, carrying the old balance, was paid in full)
  (see `public._recompute_customer_bill_statuses`).
- **A late delivery record never silently changes a generated bill.** The `flag_changed_bill`
  trigger on `deliveries` sets `flagged_for_review` when a record differs from what the bill charged
  for that day (confirming the fixed quantity, or a day after the bill, does not). The admin
  generates the bill again, or, for an earlier bill, acknowledges the flag and adds an adjustment.

## Schema and RPCs

Four new tables (`monthly_bills`, `bill_items`, `bill_adjustments`, `payments`) — see
`supabase/migrations/20261028110000_stage5_schema.sql` for the exact columns. RLS is
**admin-only select, with no insert/update/delete grant to `authenticated` at all** — every
write goes through one of these `SECURITY DEFINER` RPCs, each admin-checked internally:

| RPC | Purpose |
|---|---|
| `create_draft_bill(customer_id, billing_month)` | Computes previous balance, selects not-yet-billed billable deliveries, creates a `draft` bill. |
| `add_bill_adjustment(bill_id, amount_paise, reason)` | Signed amount — negative is a discount/credit. Allowed on draft or finalized bills, not voided. |
| `generate_bill(bill_id)` | Brings the bill and the customer's earlier bills up to today; `draft` → `finalized`; clears the flag. Repeatable. |
| `get_bill_document(bill_id)` | The whole bill as JSON for the bill page, the customer's link and the WhatsApp text. The only one callable without signing in. |
| `void_bill(bill_id, reason)` (no button) | Any non-voided status → `voided`; frees its deliveries for a future bill. Refused while a later non-voided bill carries its balance. |
| `cancel_draft_bill(bill_id)` | Draft-only; removes the bill row with its items and adjustments, keeping a copy in `audit_logs`. Refused only while a later non-voided bill really carries its balance (a bill with no charges of its own never blocks). The bill number is not reused. |
| `acknowledge_bill_flag(bill_id)` | Clears `flagged_for_review` after admin review. |
| `record_payment(payment_id, bill_id, amount_paise, method, …)` | Idempotent on the client-generated `payment_id` — a retry answers from the stored row, never double-records. Rejects a duplicate `(bill_id, transaction_reference)`. |
| `void_payment(payment_id, reason)` | Recomputes the bill's status excluding the voided payment. |

`resolve_milk_price_paise` (Stage 3) is not reused directly for billing — the price is read
from each `deliveries.price_paise_snapshot`, already resolved and immutable at delivery time,
and copied into `bill_items.price_paise` so a bill stays fully self-contained history even if
`customer_milk_rates` changes later.

## Mobile app

- `src/lib/api/bills.ts` / `src/lib/api/payments.ts` — thin wrappers, same style as the rest of
  `src/lib/api/*`.
- `src/lib/billing/status.ts` — status label/tone maps, and `paymentOutcomeStatus()`, a pure
  mirror of the server's status-derivation logic used for optimistic UI.
- `src/lib/pdf/bill-template.ts` (pure HTML builder, unit-tested) + `src/lib/pdf/generate.ts`
  (thin `expo-print`/`expo-sharing` wrapper) — `Print.printAsync` for in-app preview,
  `Print.printToFileAsync` + `Sharing.shareAsync` for the native share sheet. **Opening the
  share sheet is not the same as the bill reaching the customer** — the app never infers "sent"
  from it; `mark_bill_sent` is a separate, explicit button.
- `src/lib/pdf/billing-summary-template.ts` — the one report export (Reports tab): a
  billing-period summary (customer, billed, paid, outstanding) as a shared PDF via
  `shareHtmlAsPdf` (updated post-launch — report generation is PDF everywhere in this app, no
  CSV; see docs/web-admin.md "Report generation is PDF-only").
- Screens: `src/screens/admin/billing-list.tsx` (pick a month, see/create each customer's
  bill), `src/screens/admin/bill-detail.tsx` (full breakdown, adjustments, payments,
  finalize/recalculate/void, PDF preview/share, mark-sent, the flagged-for-review banner),
  `src/screens/admin/payments-ledger.tsx`, `src/screens/admin/billing-report.tsx`,
  `src/screens/admin/milk-types.tsx` (closing Stage 2's documented follow-up), and a Business
  Settings form added to `more/settings.tsx` (also a Stage 2 follow-up — needed for the PDF
  header).

## Deferred, documented rather than silently dropped

- **Dedicated email/WhatsApp API integrations.** The native share sheet already offers
  WhatsApp/email/etc. on-device, which satisfies "share the PDF" without building or
  configuring an unconfigured third-party integration — consistent with the Master Prompt's own
  instruction not to integrate an unconfigured service (it says this explicitly about payment
  gateways; the same judgment applies here).
- **A broader reports suite.** Only the one billing-summary PDF export exists. Candidate for a
  later stage if more report types are wanted.
- **Admin-side resolution UI for a flagged conflict beyond acknowledging it** — acknowledging
  clears the flag; actually correcting the bill is done via `add_bill_adjustment`, a manual
  admin judgment call rather than an automated recalculation (recalculating a bill the customer
  may have already been sent would contradict "never silently modify a finalized bill").

## Verification (2026-10-28)

- `supabase db push` — all 7 migrations applied cleanly (including one same-day fix,
  `20261028110005_stage5_status_case_fix.sql`, for a `CASE` expression that resolved to `text`
  instead of the `bill_status` enum — caught live-testing `record_payment` before any client
  code shipped, not in production).
- `supabase db advisors --type all` — 0 issues beyond the now-10 documented
  "callable by `authenticated`" exceptions (every admin RPC, intentional — see
  `docs/database-schema.md`) and the pre-existing leaked-password toggle.
- Live tests against the real project (temporary worker/customer/deliveries, deleted
  afterward):
  - A month of 5 completed + 2 partial + 2 missed deliveries → `create_draft_bill` subtotal
    exactly matched hand-computed integer paise (17,600), missed deliveries excluded.
  - Duplicate bill for the same customer+month rejected with a friendly error.
  - A -₹10 discount adjustment applied correctly (17,600 → 16,600).
  - `finalize_bill` on a draft succeeded; a 2nd `create_draft_bill` for the same period while
    the first was still active was rejected.
  - Two partial payments walked the bill `finalized → partially_paid → paid` exactly at the
    boundary; a retried `record_payment` with the same `payment_id` was a no-op (only one
    `payments` row existed afterward); a duplicate `transaction_reference` on the same bill was
    rejected (`23505`).
  - A late `submit_delivery_event` for a date inside the now-`paid` bill's period set
    `flagged_for_review = true` with a reason, and **left `total_payable_paise` unchanged**.
  - `void_bill` freed its deliveries; a new draft for the same customer+period picked up both
    the original deliveries and the late one (subtotal 20,350 — correct).
  - A worker's session got zero rows from `monthly_bills`/`bill_items`/`bill_adjustments`/
    `payments` (RLS).
  - All test data deleted afterward; the project is back to its pre-test state.
- `npx tsc --noEmit`, `npx eslint .`, `npx jest` (73/73), `npx expo-doctor` (20/20), `npx expo
  export --platform web` (all routes, including the new `billing/[id]` and `milk-types`,
  bundle).
