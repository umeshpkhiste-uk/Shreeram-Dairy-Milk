import { suggestMarathiName } from './marathi';

describe('suggestMarathiName', () => {
  it('translates dairy words', () => {
    expect(suggestMarathiName('ghee')).toBe('तूप');
    expect(suggestMarathiName('Cow Milk')).toBe('गाईचे दूध');
    expect(suggestMarathiName('Buffalo  Ghee ')).toBe('म्हशीचे तूप');
    expect(suggestMarathiName('Mango Ice Cream')).toBe('आंबा आईस्क्रीम');
  });

  it('spells out other words', () => {
    expect(suggestMarathiName('Gulkand')).toBe('गुल्कन्द');
    expect(suggestMarathiName('Paneer Tikka')).toBe('पनीर तिक्का');
    expect(suggestMarathiName('Mithai')).toBe('मिथै');
    expect(suggestMarathiName('')).toBe('');
  });
});
