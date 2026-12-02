import type { Locale } from '../../common/i18n';

/** Words that mark English prose. Uzbek in Latin script uses none of them, so a few in one text settle it. */
const ENGLISH = new Set(['the', 'is', 'of', 'and', 'that', 'this', 'with', 'user', 'seller', 'will', 'need', 'record', 'then', 'gave', 'as', "i'll", "i've", 'should', 'about', 'for']);

/**
 * Whether a text the model wrote is a reply in the seller's language rather than a note to itself.
 * Models narrate their plan in English before calling a tool ("The user gave ... I'll record it");
 * such text must not stand as the answer. Brand names and units in another alphabet are fine.
 */
export function addressesSeller(text: string, locale: Locale): boolean {
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (words.length === 0) return true;
  const letters = words.join('').replace(/'/g, '');
  const cyrillic = letters.replace(/[^Ѐ-ӿ]/g, '').length;
  if (locale !== 'uz') return cyrillic >= letters.length * 0.6;
  if (cyrillic > letters.length * 0.4) return false;
  const english = words.filter((word) => ENGLISH.has(word)).length;
  return english < 2 || english < words.length * 0.15;
}
