import { formatPaiseAsRupees, parseRupeesToPaise, parseSignedRupeesToPaise } from './money';
import { upiPayUrl } from './upi';

test('amounts are shown with Indian commas', () => {
  expect(formatPaiseAsRupees(99900)).toBe('₹999.00');
  expect(formatPaiseAsRupees(246050)).toBe('₹2,460.50');
  expect(formatPaiseAsRupees(12500000)).toBe('₹1,25,000.00');
  expect(formatPaiseAsRupees(1234567890)).toBe('₹1,23,45,678.90');
  expect(formatPaiseAsRupees(-500000)).toBe('₹-5,000.00');
});

test('typed amounts work with and without commas', () => {
  expect(parseRupeesToPaise('1000')).toBe(100000);
  expect(parseRupeesToPaise('1,000')).toBe(100000);
  expect(parseRupeesToPaise('1,25,000.50')).toBe(12500050);
  expect(parseRupeesToPaise('125,000')).toBe(12500000);
  for (const bad of ['', '10,50', ',500', '1,,000', '1,000,', '-5', 'abc', '1.234']) {
    expect(parseRupeesToPaise(bad)).toBeNull();
  }
  expect(parseSignedRupeesToPaise('-1,000')).toBe(-100000);
  expect(parseSignedRupeesToPaise('50')).toBe(5000);
  expect(parseSignedRupeesToPaise('0')).toBe(0);
  expect(parseSignedRupeesToPaise('--5')).toBeNull();
});

test('a UPI link has no commas in its amount', () => {
  expect(upiPayUrl({ upiId: 'a@b', name: 'A', amountPaise: 12500000, note: 'n' })).toContain('&am=125000.00&');
});
