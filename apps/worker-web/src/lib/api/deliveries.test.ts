import { listDeliveriesForWorkerSince } from './deliveries';

const rows = Array.from({ length: 2500 }, (_, i) => ({ id: String(i) }));

// The API's cap: never more than 1000 rows for one request.
jest.mock('@/lib/supabase/client', () => {
  const query = {
    select: () => query,
    eq: () => query,
    gte: () => query,
    order: () => query,
    range: async (from: number, to: number) => ({
      data: rows.slice(from, Math.min(to + 1, from + 1000)),
      error: null,
    }),
  };
  return { supabase: { from: () => query } };
});

it('reads every delivery of a long route, past the 1000-row limit', async () => {
  expect(await listDeliveriesForWorkerSince('w', '2026-12-15')).toEqual(rows);
});
