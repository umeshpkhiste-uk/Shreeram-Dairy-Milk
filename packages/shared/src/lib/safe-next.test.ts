import { safeNext } from './safe-next';

describe('safeNext', () => {
  it('keeps a page of this site', () => {
    expect(safeNext('/billing?month=2027-01-01')).toBe('/billing?month=2027-01-01');
  });

  it.each(['//evil.com', '/\\evil.com', '/\t/evil.com', '/..//evil.com', 'https://evil.com', '', null])(
    'sends %j to the dashboard',
    (next) => expect(safeNext(next)).toBe('/'),
  );
});
