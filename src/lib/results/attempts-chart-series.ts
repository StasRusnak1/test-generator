import type { ResultListItem } from "@/types/results";
import { testDisplayTopic } from "@/lib/tests/test-display-name";
import {
  displaySectionLabel,
  normalizeSectionStorageKey,
  SECTION_NONE_KEY,
} from "@/lib/tests/test-section";

export type AttemptProgressDatum = {
  x: string;
  percentage: number;
  tooltipTitle: string;
  meta: string[];
};

const dateTimeFormatter = new Intl.DateTimeFormat("uk-UA", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * Розділи, для яких є хоча б один збережений результат (включно з «Без розділу»).
 * Кожен розділ можна обрати для графіка динаміки; навіть одна спроба дає одну точку.
 */
export function sectionsWithAttempts(
  items: ResultListItem[],
): { key: string; label: string; count: number }[] {
  const byKey = new Map<string, { label: string; count: number }>();
  for (const row of items) {
    const key = normalizeSectionStorageKey(row.test?.section);
    const label =
      key === SECTION_NONE_KEY
        ? "Без розділу"
        : displaySectionLabel(row.test?.section);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { label, count: 1 });
    } else {
      existing.count += 1;
    }
  }
  return [...byKey.entries()]
    .map(([key, v]) => ({ key, label: v.label, count: v.count }))
    .sort((a, b) => {
      if (a.key === SECTION_NONE_KEY) {
        return 1;
      }
      if (b.key === SECTION_NONE_KEY) {
        return -1;
      }
      return a.label.localeCompare(b.label, "uk");
    });
}

function formatAttemptMeta(row: ResultListItem): string[] {
  return [
    dateTimeFormatter.format(new Date(row.createdAt)),
    `Правильних: ${row.score} з ${row.totalQuestions}`,
    `Відсоток: ${row.percentage}%`,
  ];
}

export function buildAttemptSeriesForTest(
  testId: string,
  items: ResultListItem[],
): AttemptProgressDatum[] {
  const rows = items
    .filter((r) => r.testId === testId)
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );

  return rows.map((row, i) => ({
    x: `Спроба ${i + 1}`,
    percentage: row.percentage,
    tooltipTitle: `Спроба ${i + 1}`,
    meta: formatAttemptMeta(row),
  }));
}

export function buildAttemptSeriesForSection(
  sectionKey: string,
  items: ResultListItem[],
): AttemptProgressDatum[] {
  const rows = items
    .filter(
      (r) => normalizeSectionStorageKey(r.test?.section) === sectionKey,
    )
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );

  return rows.map((row, i) => ({
    x: `Спроба ${i + 1}`,
    percentage: row.percentage,
    tooltipTitle: testDisplayTopic(row.test) || `Спроба ${i + 1}`,
    meta: formatAttemptMeta(row),
  }));
}
