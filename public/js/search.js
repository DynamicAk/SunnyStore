const dictionary = {
  rice: 'चावल chawal chaval basmati',
  sugar: 'चीनी chini cheeni shakkar',
  flour: 'आटा atta aata gehun',
  lentil: 'दाल dal daal',
  milk: 'दूध doodh dudh',
  oil: 'तेल tel tail',
  salt: 'नमक namak',
  tea: 'चाय chai',
  potato: 'आलू aloo alu',
  onion: 'प्याज pyaaz pyaz',
  spices: 'मसाला masala',
};
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row.at(-1);
}
export function matches(product, query) {
  const base = [product.name, product.keywords, product.description].join(' ').toLowerCase();
  const terms =
    base +
    ' ' +
    Object.entries(dictionary)
      .filter(([word]) => base.includes(word))
      .map(([, words]) => words)
      .join(' ');
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every(
      (word) =>
        terms.includes(word) ||
        (word.length >= 3 && terms.split(/\s+/).some((term) => distance(term, word) <= 1)),
    );
}
export function quantityForBudget(budget, rate, rounding) {
  return Math.floor((budget * 1000 + 499) / rate / rounding) * rounding;
}
