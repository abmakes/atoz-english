import { MAX_GENERATION_WORD_LENGTH } from './generation';
import { normalizeImageKeyword } from './inventory';

const GENERIC_PART = /^[a-z]+(?:-[a-z]+)*$/;

export function isGenericVocabularyWord(value: string) {
  const word = normalizeImageKeyword(value);
  if (!word || word.length > MAX_GENERATION_WORD_LENGTH) return false;
  const parts = word.split(' ');
  return parts.length <= 3 && parts.every(part => GENERIC_PART.test(part));
}

/** A single vocabulary word already present as the whole row query. Longer text is not suggested. */
export function suggestedGenericWord(query: string) {
  const word = query.trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z]+(?:-[A-Za-z]+)*$/.test(word) || word.length > MAX_GENERATION_WORD_LENGTH) return '';
  return word;
}

export function confirmedCuratorWord(value: string | null | undefined) {
  const word = (value ?? '').trim().replace(/\s+/g, ' ');
  return isGenericVocabularyWord(word) ? word : '';
}

export function curatorLinkForConfirmedWord(value: string) {
  const word = confirmedCuratorWord(value);
  if (!word) return null;
  return `/tools/image-curator?${new URLSearchParams({ word }).toString()}`;
}
