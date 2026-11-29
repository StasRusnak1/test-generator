import type { Test } from "@/types/test";

/** Внутрішній ключ для тестів без розділу */
export const SECTION_NONE_KEY = "__none__";

export function normalizeSectionStorageKey(
  section: string | undefined | null,
): string {
  const t = section?.trim();
  if (!t) {
    return SECTION_NONE_KEY;
  }
  return t.toLowerCase();
}

export function displaySectionLabel(section: string | undefined | null): string {
  const t = section?.trim();
  return t ? t : "Без розділу";
}

export function uniqueSortedSectionsFromTests(tests: Test[]): string[] {
  const set = new Set<string>();
  for (const t of tests) {
    const s = t.section?.trim();
    if (s) {
      set.add(s);
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, "uk"));
}

/** Об’єднує назви розділів з тестів і локальних пресетів (без дублікатів). */
export function mergeSectionOptionLists(
  fromTests: string[],
  fromPresets: string[],
): string[] {
  const set = new Set<string>();
  for (const x of fromTests) {
    const t = x.trim();
    if (t) {
      set.add(t);
    }
  }
  for (const x of fromPresets) {
    const t = x.trim();
    if (t) {
      set.add(t);
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, "uk"));
}
