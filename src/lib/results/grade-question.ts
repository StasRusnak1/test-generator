import type { Question } from "@/types/test";

function normalizeAnswer(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function arraysEqualAsSets(a: string[], b: string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const sa = [...a].map(normalizeAnswer).sort();
  const sb = [...b].map(normalizeAnswer).sort();
  return sa.every((v, i) => v === sb[i]);
}

export function gradeQuestion(
  question: Question,
  selectedAnswers: string[],
): boolean {
  const correct = question.correctAnswers;
  const selected = selectedAnswers ?? [];

  if (question.type === "short_answer") {
    if (selected.length === 0) {
      return false;
    }
    const user = normalizeAnswer(selected[0] ?? "");
    if (!user) {
      return false;
    }
    return correct.some((c) => normalizeAnswer(c) === user);
  }

  return arraysEqualAsSets(selected, correct);
}
