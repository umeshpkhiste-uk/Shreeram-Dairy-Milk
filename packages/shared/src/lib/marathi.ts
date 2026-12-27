// Suggests a Marathi name for an English item name: dairy words are translated,
// any other word is spelled out phonetically. The admin can still edit it.

const WORDS: Record<string, string> = {
  cow: 'गाईचे', buffalo: 'म्हशीचे', milk: 'दूध', ghee: 'तूप', curd: 'दही', dahi: 'दही',
  buttermilk: 'ताक', taak: 'ताक', chaas: 'ताक', butter: 'लोणी', paneer: 'पनीर',
  cheese: 'चीज', cream: 'क्रीम', malai: 'मलाई', khoa: 'खवा', khava: 'खवा', lassi: 'लस्सी',
  shrikhand: 'श्रीखंड', aamrakhand: 'आम्रखंड', basundi: 'बासुंदी', rabdi: 'रबडी',
  kulfi: 'कुल्फी', peda: 'पेढा', pedha: 'पेढा', barfi: 'बर्फी', mango: 'आंबा',
  kesar: 'केशर', saffron: 'केशर', sweet: 'गोड', icecream: 'आईस्क्रीम',
  flavoured: 'स्वादाचे', flavored: 'स्वादाचे', toned: 'टोन्ड', full: 'फुल',
};

// Longest first, so "chh" wins over "ch" and "aa" over "a".
const CONSONANTS: [string, string][] = [
  ['chh', 'छ'], ['kh', 'ख'], ['gh', 'घ'], ['ch', 'च'], ['jh', 'झ'], ['th', 'थ'], ['dh', 'ध'],
  ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'], ['k', 'क'], ['g', 'ग'], ['j', 'ज'], ['t', 'त'],
  ['d', 'द'], ['n', 'न'], ['p', 'प'], ['b', 'ब'], ['m', 'म'], ['y', 'य'], ['r', 'र'],
  ['l', 'ल'], ['v', 'व'], ['w', 'व'], ['s', 'स'], ['h', 'ह'], ['f', 'फ'], ['z', 'झ'],
  ['q', 'क'], ['c', 'क'], ['x', 'क्स'],
];
// [latin, independent vowel, vowel sign after a consonant]
const VOWELS: [string, string, string][] = [
  ['aa', 'आ', 'ा'], ['ee', 'ई', 'ी'], ['oo', 'ऊ', 'ू'], ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'],
  ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो'],
];

function transliterate(word: string): string {
  let out = '';
  let afterConsonant = false;
  for (let i = 0; i < word.length; ) {
    const vowel = VOWELS.find(([l]) => word.startsWith(l, i));
    if (vowel) {
      i += vowel[0].length;
      // A word-final "a" or "i" is said long: tikka → तिक्का, lassi → लस्सी.
      const last = i === word.length;
      const sign = last && vowel[0] === 'a' ? 'ा' : last && vowel[0] === 'i' ? 'ी' : vowel[2];
      out += afterConsonant ? sign : vowel[1];
      afterConsonant = false;
      continue;
    }
    const consonant = CONSONANTS.find(([l]) => word.startsWith(l, i));
    if (consonant) {
      if (afterConsonant) out += '्';
      out += consonant[1];
      i += consonant[0].length;
      afterConsonant = true;
      continue;
    }
    out += word[i];
    i += 1;
    afterConsonant = false;
  }
  return out;
}

export function suggestMarathiName(english: string): string {
  return english
    .trim()
    .toLowerCase()
    .replace(/ice\s*cream/g, 'icecream')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => WORDS[w] ?? transliterate(w))
    .join(' ');
}
