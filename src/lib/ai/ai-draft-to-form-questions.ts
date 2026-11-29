import { optionIndexToken } from "@/lib/test-option-index-tokens";
import type { Question } from "@/types/test";

export function aiGeneratedQuestionsToFormState(
  questions: Question[],
): Question[] {
  return questions.map((q, i) => {
    const id = q.id?.trim() || `q_${Date.now()}_${i}`;

    if (q.type === "short_answer") {
      return {
        ...q,
        id,
        options: [],
        correctAnswers: [...q.correctAnswers],
      };
    }

    if (q.type === "true_false") {
      const correct = q.correctAnswers[0] === "false" ? "false" : "true";
      const idx = correct === "false" ? 1 : 0;
      return {
        ...q,
        id,
        options: ["true", "false"],
        correctAnswers: [optionIndexToken(idx)],
      };
    }

    const options = [...q.options];
    const tokens: string[] = [];
    for (let oi = 0; oi < options.length; oi++) {
      const opt = options[oi];
      if (q.correctAnswers.some((c) => c === opt)) {
        tokens.push(optionIndexToken(oi));
      }
    }

    if (q.type === "single_choice" && tokens.length > 1) {
      return {
        ...q,
        id,
        options,
        correctAnswers: [tokens[0]!],
      };
    }

    return {
      ...q,
      id,
      options,
      correctAnswers: tokens,
    };
  });
}
