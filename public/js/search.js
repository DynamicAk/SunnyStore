// Shared, local grocery search for the customer and owner interfaces.
// Alias groups are intentionally small and editable; no external translation service.
const dictionary = [
  'rice चावल chawal chaval basmati',
  'sugar चीनी chini cheeni shakkar',
  'flour आटा atta aata gehun गेहूं wheat',
  'lentil lentils दाल dal daal pulses',
  'milk दूध doodh dudh',
  'oil तेल tel tail',
  'salt नमक namak',
  'tea चाय chai',
  'potato potatoes आलू aloo alu',
  'onion onions प्याज प्याज़ pyaaz pyaz',
  'spice spices मसाला masala',
  'ghee घी ghi',
  'curd yogurt yoghurt दही dahi',
  'butter मक्खन makkhan',
  'chickpea chickpeas chana चना',
  'turmeric हल्दी haldi',
  'cumin जीरा jeera jira',
  'coriander धनिया dhaniya dhania',
  'tomato tomatoes टमाटर tamatar',
  'soap साबुन sabun',
];
function tokens(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) || [];
}
const aliases = dictionary.map(tokens);

// One insertion, deletion, substitution, or adjacent transposition.
// Bounded linear comparison instead of an edit-distance matrix for every token.
function oneEdit(a, b) {
  if (a === b) return true;
  const x = Array.from(a), y = Array.from(b);
  if (Math.abs(x.length - y.length) > 1) return false;
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  if (x.length === y.length) {
    if (x.slice(i + 1).join('') === y.slice(i + 1).join('')) return true;
    return i + 1 < x.length && x[i] === y[i + 1] && x[i + 1] === y[i]
      && x.slice(i + 2).join('') === y.slice(i + 2).join('');
  }
  const longer = x.length > y.length ? x : y;
  const shorter = x.length > y.length ? y : x;
  return longer.slice(i + 1).join('') === shorter.slice(i).join('');
}
function expand(words) {
  const index = new Set(words);
  for (const group of aliases) {
    if (group.some(word => index.has(word))) group.forEach(word => index.add(word));
  }
  return index;
}
export function createMatcher(query) {
  const requested = tokens(query);
  if (!requested.length) return () => true;
  return (product, categoryName = '') => {
    const primary = tokens([product?.name, product?.keywords, product?.description].join(' '));
    const index = expand(primary);
    // Category is searchable but its aliases must not label every product in
    // a broad category as a particular grocery item.
    for (const word of tokens(categoryName)) index.add(word);
    const available = [...index];
    return requested.every(word => available.some(term =>
      term.includes(word) ||
      (Array.from(word).length >= 3 && Array.from(term).length >= 3 && oneEdit(term, word))
    ));
  };
}
export function matches(product, query, categoryName = '') {
  return createMatcher(query)(product, categoryName);
}
export function voiceSearchLanguage(language = '') {
  return /^hi(?:-|$)/i.test(language) ? 'hi-IN' : 'en-IN';
}
export function quantityForBudget(budget, rate, rounding) {
  return Math.floor((budget * 1000 + 499) / rate / rounding) * rounding;
}
