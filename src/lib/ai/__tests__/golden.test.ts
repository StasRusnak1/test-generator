/**
 * Golden-тести: фіксують поведінку публічних функцій парсингу та нормалізації
 * (результат або помилку) до рефакторингу. Снапшоти не мають змінюватися.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { parseJsonFromLlmOutput } from "@/lib/ai/parse-llm-json";
import {
  normalizeAiJsonToCreatePayload,
  normalizeRegeneratedQuestionsJson,
} from "@/lib/ai/normalize-ai-test";
import { LLM_OUTPUT_FIXTURES } from "./fixtures/llm-outputs";
import {
  NORMALIZE_QUESTIONS_FIXTURES,
  NORMALIZE_TEST_FIXTURES,
} from "./fixtures/normalize-inputs";

export const FIXED_NOW = new Date("2026-01-01T00:00:00.000Z");

function outcome(run: () => unknown) {
  try {
    return { threw: false, value: run() };
  } catch (error) {
    return {
      threw: true,
      name: error instanceof Error ? error.name : typeof error,
      isError: error instanceof Error,
      isZodError: error instanceof ZodError,
      message: error instanceof Error ? error.message : String(error),
      issues: error instanceof ZodError ? error.issues : undefined,
    };
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(FIXED_NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("golden: parseJsonFromLlmOutput", () => {
  it.each(LLM_OUTPUT_FIXTURES)("$id $description", (fixture) => {
    expect(outcome(() => parseJsonFromLlmOutput(fixture.text))).toMatchSnapshot();
  });
});

describe("golden: normalizeAiJsonToCreatePayload", () => {
  it.each(NORMALIZE_TEST_FIXTURES)("$id $description", (fixture) => {
    expect(
      outcome(() => normalizeAiJsonToCreatePayload(fixture.raw, fixture.hints)),
    ).toMatchSnapshot();
  });
});

describe("golden: normalizeRegeneratedQuestionsJson", () => {
  it.each(NORMALIZE_QUESTIONS_FIXTURES)("$id $description", (fixture) => {
    expect(
      outcome(() =>
        normalizeRegeneratedQuestionsJson(
          fixture.raw,
          fixture.expectedCount,
          fixture.allowedTypes,
        ),
      ),
    ).toMatchSnapshot();
  });
});
