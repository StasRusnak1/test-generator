import type { Question } from "@/types/test";

export const OPT_IDX_PREFIX = "__optIdx:";

export function optionIndexToken(optionIndex: number) {
  return `${OPT_IDX_PREFIX}${optionIndex}`;
}

export function parseOptionIndexToken(value: string): number | null {
  if (!value.startsWith(OPT_IDX_PREFIX)) {
    return null;
  }
  const n = Number.parseInt(value.slice(OPT_IDX_PREFIX.length), 10);
  return Number.isFinite(n) ? n : null;
}

export function optionTokensToAnswerStrings(
  question: Question,
  stored: string[],
): string[] {
  if (question.type === "short_answer") {
    return stored;
  }

  if (question.type === "multiple_choice") {
    const texts: string[] = [];
    for (const token of stored) {
      const idx = parseOptionIndexToken(token);
      if (idx != null && question.options[idx] !== undefined) {
        texts.push(question.options[idx]);
      }
    }
    return texts;
  }

  if (stored.length === 0) {
    return [];
  }
  const idx = parseOptionIndexToken(stored[0] ?? "");
  if (idx != null && question.options[idx] !== undefined) {
    return [question.options[idx]];
  }
  return [];
}
