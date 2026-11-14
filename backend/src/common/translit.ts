/** Uzbek Latin → Cyrillic transliteration, good enough to build search queries (tort → торт). */
const DIGRAPHS: [string, string][] = [
  ["o'", 'ў'], ["g'", 'ғ'], ['sh', 'ш'], ['ch', 'ч'], ['ng', 'нг'], ['yo', 'ё'], ['yu', 'ю'], ['ya', 'я'], ['ye', 'е'], ['ts', 'ц'],
];
const LETTERS: Record<string, string> = {
  a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п',
  q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з', c: 'к', w: 'в', "'": 'ъ',
};

export function latinToCyrillic(input: string): string {
  const text = input.toLowerCase().replace(/[ʻʼ’‘`]/g, "'");
  let out = '';
  for (let i = 0; i < text.length; ) {
    const pair = DIGRAPHS.find(([latin]) => text.startsWith(latin, i));
    if (pair) {
      out += pair[1];
      i += pair[0].length;
    } else if (text[i] === 'e' && (i === 0 || /[\s-]/.test(text[i - 1]))) {
      out += 'э'; // word-initial e
      i += 1;
    } else {
      out += LETTERS[text[i]] ?? text[i];
      i += 1;
    }
  }
  return out;
}

export function hasCyrillic(text: string): boolean {
  return /[Ѐ-ӿ]/.test(text);
}

/** Lower-cased name with punctuation collapsed; the stable key used to match listings to products. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[ʻʼ’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
