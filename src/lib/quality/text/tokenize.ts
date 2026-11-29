/**
 * Нормалізація та токенізація unicode-word@1 (docs/quality-analysis.md §6.7).
 */
import { STOPWORDS_UK_V1, STOPWORDS_UK_V1_ID } from "@/lib/quality/text/stopwords-uk-v1";

export const TOKENIZER_ID = "unicode-word@1";

/** Варіанти апострофа, що зводяться до ASCII ' */
const APOSTROPHES = /[’ʼ‘`]/g;

const WORD = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu;

/** NFC → нижній регістр (uk) → уніфікація апострофів */
export function normalizeForTokens(text: string): string {
  return text.normalize("NFC").toLocaleLowerCase("uk").replace(APOSTROPHES, "'");
}

export function tokenize(text: string): string[] {
  return normalizeForTokens(text).match(WORD) ?? [];
}

let stopwordSet: Set<string> | null = null;

/** stopwords-uk@1, нормалізований тими самими правилами, що й токени */
export function getStopwords(): ReadonlySet<string> {
  stopwordSet ??= new Set(STOPWORDS_UK_V1.map(normalizeForTokens));
  return stopwordSet;
}

export const STOPWORDS_ID = STOPWORDS_UK_V1_ID;

/** Токени без стоп-слів — вхід для TF-IDF */
export function contentTokens(text: string): string[] {
  const stopwords = getStopwords();
  return tokenize(text).filter((t) => !stopwords.has(t));
}
