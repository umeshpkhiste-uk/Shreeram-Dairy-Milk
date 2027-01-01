import { phoneSynced } from './phone-synced';

const now = new Date('2027-01-02T05:00:00Z'); // 10:30 AM in India
const asked = '2027-01-02T04:00:00.123456+00:00';
const sync = (synced_at: string, sync_request: string | null) => ({ synced_at, sync_request });

test('a phone is synced only with today’s data and the last Sync now', () => {
  expect(phoneSynced(undefined, null, now)).toBe(false);
  expect(phoneSynced(sync('2027-01-02T04:30:00Z', asked), asked, now)).toBe(true);
  // Finished after the button was pressed, but had read the data before.
  expect(phoneSynced(sync('2027-01-02T04:30:00Z', '2027-01-01T04:00:00Z'), asked, now)).toBe(false);
  expect(phoneSynced(sync('2027-01-02T04:30:00Z', null), asked, now)).toBe(false);
  // Nobody pressed Sync now yet.
  expect(phoneSynced(sync('2027-01-02T04:30:00Z', null), null, now)).toBe(true);
  // 11:55 PM and 12:05 AM in India.
  expect(phoneSynced(sync('2027-01-01T18:25:00Z', asked), asked, now)).toBe(false);
  expect(phoneSynced(sync('2027-01-01T18:35:00Z', null), null, now)).toBe(true);
});
