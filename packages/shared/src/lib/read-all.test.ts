import { readAll, readByIds } from './read-all';

// The API's cap: never more than 1000 rows for one request.
const api = (rows: number[]) => async (from: number, to: number) => ({
  data: rows.slice(from, Math.min(to + 1, from + 1000)),
  error: null,
});
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

it.each([0, 999, 1000, 1001, 2500])('reads all of %i rows', async (n) => {
  expect(await readAll(api(upTo(n)))).toEqual(upTo(n));
});

it('passes an error on, also from a later page', async () => {
  const page = async (from: number) =>
    from === 0 ? { data: upTo(1000), error: null } : { data: null, error: new Error('lost') };
  await expect(readAll(page)).rejects.toThrow('lost');
});

it('asks for each id once, in groups, and reads past 1000 rows in a group', async () => {
  const ids = upTo(450).map(String);
  const asked: number[] = [];
  const rows = await readByIds([...ids, '0'], (group, from, to) => {
    if (from === 0) asked.push(group.length);
    return api(group.flatMap((id) => upTo(6).map(() => Number(id))))(from, to);
  });
  expect(asked).toEqual([200, 200, 50]);
  expect(rows).toHaveLength(450 * 6);
});
