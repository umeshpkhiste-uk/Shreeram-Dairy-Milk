import { deliveredThrough, formatDate, formatDateTime, formatDateWithWeekday } from './date';

describe('date formats', () => {
  it('shows every single date as DD/MM/YYYY', () => {
    expect(formatDate('2026-11-05')).toBe('05/11/2026');
    expect(formatDateWithWeekday('2026-11-27')).toBe('Friday, 27/11/2026');
  });

  it('shows a moment in India time', () => {
    // 18:08 UTC is 23:38 in India.
    expect(formatDateTime('2026-11-27T18:08:00Z')).toMatch(/^27\/11\/2026, 11:38\s?pm$/i);
    // 20:00 UTC is already the next day in India.
    expect(formatDateTime('2026-11-27T20:00:00Z')).toMatch(/^28\/11\/2026, 1:30\s?am$/i);
  });
});

it('counts a day as delivered from 9 AM in India', () => {
  expect(deliveredThrough(new Date('2027-01-01T08:59:59+05:30'))).toBe('2026-12-31');
  expect(deliveredThrough(new Date('2027-01-01T09:00:00+05:30'))).toBe('2027-01-01');
  expect(deliveredThrough(new Date('2027-01-01T23:59:59+05:30'))).toBe('2027-01-01');
});
