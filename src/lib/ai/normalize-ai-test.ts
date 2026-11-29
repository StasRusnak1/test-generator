import {
  normalizeAiJsonToCreatePayloadDetailed,
  normalizeRegeneratedQuestionsJsonDetailed,
  type NormalizeAiHints,
} from "@/lib/ai/normalize-ai-test-detailed";
import type { CreateTestPayload, Question, QuestionType } from "@/types/test";

export {
  normalizeAiJsonToCreatePayloadDetailed,
  normalizeRegeneratedQuestionsJsonDetailed,
} from "@/lib/ai/normalize-ai-test-detailed";
export type {
  NormalizationRule,
  NormalizationTransformation,
  NormalizeAiHints,
  NormalizeQuestionsResult,
  NormalizeTestResult,
} from "@/lib/ai/normalize-ai-test-detailed";

/** Обгортка зі старим API: кидає оригінальну помилку (ZodError / Error) без змін. */
export function normalizeRegeneratedQuestionsJson(
  raw: unknown,
  expectedCount: number,
  allowedTypes: QuestionType[],
): Question[] {
  const result = normalizeRegeneratedQuestionsJsonDetailed(
    raw,
    expectedCount,
    allowedTypes,
  );
  if (!result.ok) {
    throw result.error;
  }
  return result.questions;
}

/** Обгортка зі старим API: кидає оригінальну помилку (ZodError / Error) без змін. */
export function normalizeAiJsonToCreatePayload(
  raw: unknown,
  hints: NormalizeAiHints,
): CreateTestPayload {
  const result = normalizeAiJsonToCreatePayloadDetailed(raw, hints);
  if (!result.ok) {
    throw result.error;
  }
  return result.payload;
}
