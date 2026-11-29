/**
 * question_text@1: питання представлене лише своїм текстом (D9, S3, D27).
 */
export const QUESTION_REPRESENTATION = { id: "question_text", version: 1 } as const;

export type AnalyzableQuestion = {
  /** Позиція в масиві questions сирого JSON */
  index: number;
  text: string;
};

/** Текст питання з обрізаними краями та стиснутими пробілами; null — питання не аналізоване */
export function representQuestion(item: unknown): string | null {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return null;
  }
  const text = (item as Record<string, unknown>).text;
  if (typeof text !== "string") {
    return null;
  }
  const normalized = text.trim().replace(/\s+/g, " ");
  return normalized.length > 0 ? normalized : null;
}

/** Аналізовані питання лише в межах запитаних N позицій (D27) */
export function analyzableQuestions(
  items: unknown,
  requestedCount: number,
): AnalyzableQuestion[] {
  if (!Array.isArray(items)) {
    return [];
  }
  const result: AnalyzableQuestion[] = [];
  items.slice(0, Math.max(0, requestedCount)).forEach((item, index) => {
    const text = representQuestion(item);
    if (text !== null) {
      result.push({ index, text });
    }
  });
  return result;
}
