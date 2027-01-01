/** The API returns at most this many rows for one request (supabase/config.toml, max_rows). */
const PAGE = 1000;

/** Every row of a list, however long. The query needs an order that ends in a unique column. */
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

/** Every row for these ids. Ids travel in the web address, which is refused somewhere above 600. */
export async function readByIds<T>(
  ids: string[],
  page: (ids: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const groups = Array.from({ length: Math.ceil(unique.length / 200) }, (_, i) =>
    unique.slice(i * 200, (i + 1) * 200),
  );
  return (await Promise.all(groups.map((g) => readAll((from, to) => page(g, from, to))))).flat();
}
