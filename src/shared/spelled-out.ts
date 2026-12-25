const SMALL =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
/** Around the number, and nothing about how much it is. */
const FILLER = ['and', 'dollars', 'dollar', 'only', 'exactly', 'us', 'a', 'per', 'month'];

/**
 * How many dollars an amount in English words is, such as 1850 for "One Thousand Eight Hundred Fifty and 00/100
 * Dollars". Null when it's anything else, or has cents.
 */
export function dollarsInWords(written: string): number | null {
  const words = written
    .toLowerCase()
    .replace(/\b(?:no|00)\s*\/\s*100\b|\b(?:no|zero) cents\b/g, ' ')
    .split(/[^a-z\d]+/)
    .filter((word) => word !== '' && !FILLER.includes(word));
  let thousands = 0;
  let rest = 0;
  if (words.length === 0) return null;
  for (const word of words) {
    if (SMALL.includes(word)) rest += SMALL.indexOf(word);
    else if (TENS.includes(word)) rest += (TENS.indexOf(word) + 2) * 10;
    else if (word === 'hundred') rest *= 100;
    else if (word === 'thousand') {
      thousands = rest * 1000;
      rest = 0;
    } else return null;
  }
  return thousands + rest || null;
}
