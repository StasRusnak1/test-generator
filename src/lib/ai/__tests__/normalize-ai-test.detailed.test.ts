import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import {
  normalizeAiJsonToCreatePayloadDetailed,
  normalizeRegeneratedQuestionsJsonDetailed,
  type NormalizationTransformation,
  type NormalizeQuestionsResult,
  type NormalizeTestResult,
} from "@/lib/ai/normalize-ai-test-detailed";
import {
  normalizeAiJsonToCreatePayload,
  normalizeRegeneratedQuestionsJson,
} from "@/lib/ai/normalize-ai-test";
import {
  NORMALIZE_QUESTIONS_FIXTURES,
  NORMALIZE_TEST_FIXTURES,
} from "./fixtures/normalize-inputs";

// Шпигуємо за detailed-функціями, щоб отримати саме той результат,
// який обгортка отримала всередині, і перевірити ідентичність помилки.
vi.mock("@/lib/ai/normalize-ai-test-detailed", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ai/normalize-ai-test-detailed")>();
  return {
    ...actual,
    normalizeAiJsonToCreatePayloadDetailed: vi.fn(
      actual.normalizeAiJsonToCreatePayloadDetailed,
    ),
    normalizeRegeneratedQuestionsJsonDetailed: vi.fn(
      actual.normalizeRegeneratedQuestionsJsonDetailed,
    ),
  };
});

const FIXED_NOW = new Date("2026-01-01T00:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(FIXED_NOW);
  vi.mocked(normalizeAiJsonToCreatePayloadDetailed).mockClear();
  vi.mocked(normalizeRegeneratedQuestionsJsonDetailed).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

function testFixture(id: string) {
  const fixture = NORMALIZE_TEST_FIXTURES.find((f) => f.id === id);
  if (!fixture) {
    throw new Error(`Unknown fixture ${id}`);
  }
  return fixture;
}

function questionsFixture(id: string) {
  const fixture = NORMALIZE_QUESTIONS_FIXTURES.find((f) => f.id === id);
  if (!fixture) {
    throw new Error(`Unknown fixture ${id}`);
  }
  return fixture;
}

function runTest(id: string): NormalizeTestResult {
  const f = testFixture(id);
  return normalizeAiJsonToCreatePayloadDetailed(f.raw, f.hints);
}

function runQuestions(id: string): NormalizeQuestionsResult {
  const f = questionsFixture(id);
  return normalizeRegeneratedQuestionsJsonDetailed(
    f.raw,
    f.expectedCount,
    f.allowedTypes,
  );
}

function forQuestion(ts: NormalizationTransformation[], index: number) {
  return ts.filter((t) => t.scope === "question" && t.questionIndex === index);
}

function testScope(ts: NormalizationTransformation[]) {
  return ts.filter((t) => t.scope === "test");
}

function capture(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to throw");
}

function lastResult<T>(fn: unknown): T {
  const results = vi.mocked(fn as (...args: unknown[]) => unknown).mock.results;
  expect(results).toHaveLength(1);
  expect(results[0]!.type).toBe("return");
  return results[0]!.value as T;
}

describe("wrapper identity: normalizeAiJsonToCreatePayload", () => {
  it.each(NORMALIZE_TEST_FIXTURES)("$id $description", (fixture) => {
    let returned: unknown;
    let thrown: unknown;
    try {
      returned = normalizeAiJsonToCreatePayload(fixture.raw, fixture.hints);
    } catch (error) {
      thrown = error;
    }
    const result = lastResult<NormalizeTestResult>(
      normalizeAiJsonToCreatePayloadDetailed,
    );

    if (result.ok) {
      expect(thrown).toBeUndefined();
      expect(returned).toBe(result.payload);
    } else {
      expect(thrown).toBe(result.error);
    }
  });

  it.each(["N19", "N20", "N21a", "N21b"])(
    "%s rethrows the original ZodError",
    (id) => {
      const f = testFixture(id);
      const thrown = capture(() => normalizeAiJsonToCreatePayload(f.raw, f.hints));
      const result = lastResult<NormalizeTestResult>(
        normalizeAiJsonToCreatePayloadDetailed,
      );
      expect(result.ok).toBe(false);
      expect(thrown).toBe(!result.ok && result.error);
      expect(thrown).toBeInstanceOf(ZodError);
    },
  );

  it.each(["N07", "N08", "N11", "N14"])(
    "%s rethrows the original plain Error",
    (id) => {
      const f = testFixture(id);
      const thrown = capture(() => normalizeAiJsonToCreatePayload(f.raw, f.hints));
      const result = lastResult<NormalizeTestResult>(
        normalizeAiJsonToCreatePayloadDetailed,
      );
      expect(result.ok).toBe(false);
      expect(thrown).toBe(!result.ok && result.error);
      expect(thrown).toBeInstanceOf(Error);
      expect(thrown).not.toBeInstanceOf(ZodError);
    },
  );
});

describe("wrapper identity: normalizeRegeneratedQuestionsJson", () => {
  it.each(NORMALIZE_QUESTIONS_FIXTURES)("$id $description", (fixture) => {
    let returned: unknown;
    let thrown: unknown;
    try {
      returned = normalizeRegeneratedQuestionsJson(
        fixture.raw,
        fixture.expectedCount,
        fixture.allowedTypes,
      );
    } catch (error) {
      thrown = error;
    }
    const result = lastResult<NormalizeQuestionsResult>(
      normalizeRegeneratedQuestionsJsonDetailed,
    );

    if (result.ok) {
      expect(thrown).toBeUndefined();
      expect(returned).toBe(result.questions);
    } else {
      expect(thrown).toBe(result.error);
    }
  });

  it("R04 rethrows the original ZodError", () => {
    const f = questionsFixture("R04");
    const thrown = capture(() =>
      normalizeRegeneratedQuestionsJson(f.raw, f.expectedCount, f.allowedTypes),
    );
    const result = lastResult<NormalizeQuestionsResult>(
      normalizeRegeneratedQuestionsJsonDetailed,
    );
    expect(thrown).toBe(!result.ok && result.error);
    expect(thrown).toBeInstanceOf(ZodError);
  });

  it.each(["R02", "R05"])("%s rethrows the original plain Error", (id) => {
    const f = questionsFixture(id);
    const thrown = capture(() =>
      normalizeRegeneratedQuestionsJson(f.raw, f.expectedCount, f.allowedTypes),
    );
    const result = lastResult<NormalizeQuestionsResult>(
      normalizeRegeneratedQuestionsJsonDetailed,
    );
    expect(thrown).toBe(!result.ok && result.error);
    expect(thrown).not.toBeInstanceOf(ZodError);
  });
});

describe("transformations: full test", () => {
  it("N01 conforming output records nothing", () => {
    const r = runTest("N01");
    expect(r.ok).toBe(true);
    expect(r.transformations).toEqual([]);
  });

  it("N02 trims with exact before/after, in pipeline order", () => {
    const r = runTest("N02");
    expect(r.ok).toBe(true);
    expect(r.transformations).toEqual([
      { scope: "question", questionIndex: 0, rule: "id_trimmed", field: "id", before: "  q1 ", after: "q1" },
      { scope: "question", questionIndex: 0, rule: "text_trimmed", field: "text", before: "  Питання 1?  ", after: "Питання 1?" },
      { scope: "question", questionIndex: 0, rule: "options_trimmed", field: "options", before: [" A1", "B1 ", "C1"], after: ["A1", "B1", "C1"] },
      { scope: "question", questionIndex: 0, rule: "correct_answers_trimmed", field: "correctAnswers", before: [" A1 "], after: ["A1"] },
      { scope: "question", questionIndex: 0, rule: "explanation_trimmed", field: "explanation", before: " Пояснення 1 ", after: "Пояснення 1" },
      { scope: "test", rule: "description_trimmed", field: "description", before: "  Тест з історії  ", after: "Тест з історії" },
    ]);
  });

  it("N03 generated ids record the original value and the generated id", () => {
    const r = runTest("N03");
    const ts = FIXED_NOW.getTime();
    expect(r.transformations).toEqual([
      { scope: "question", questionIndex: 0, rule: "id_generated", field: "id", before: undefined, after: `q_${ts}_0` },
      { scope: "question", questionIndex: 1, rule: "id_generated", field: "id", before: "   ", after: `q_${ts}_1` },
    ]);
  });

  it("N04 empty and duplicate options", () => {
    const r = runTest("N04");
    expect(forQuestion(r.transformations, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "options_trimmed", field: "options", before: ["A1", "", "B1", "A1", "C1", "  "], after: ["A1", "", "B1", "A1", "C1", ""] },
      { scope: "question", questionIndex: 0, rule: "empty_options_removed", field: "options", before: ["A1", "", "B1", "A1", "C1", ""], after: ["A1", "B1", "A1", "C1"] },
      { scope: "question", questionIndex: 0, rule: "duplicate_options_removed", field: "options", before: ["A1", "B1", "A1", "C1"], after: ["A1", "B1", "C1"] },
    ]);
  });

  it("N05 empty answer and answer outside options", () => {
    const r = runTest("N05");
    expect(forQuestion(r.transformations, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "empty_correct_answers_removed", field: "correctAnswers", before: ["Z1", "", "A1"], after: ["Z1", "A1"] },
      { scope: "question", questionIndex: 0, rule: "correct_answer_not_in_options_removed", field: "correctAnswers", before: ["Z1", "A1"], after: ["A1"] },
    ]);
  });

  it("N06 extra correct answer for single_choice", () => {
    const r = runTest("N06");
    expect(forQuestion(r.transformations, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "single_choice_extra_correct_removed", field: "correctAnswers", before: ["B1", "A1"], after: ["B1"] },
    ]);
  });

  it("N09 disallowed type replaced, then extra answer removed", () => {
    const r = runTest("N09");
    expect(forQuestion(r.transformations, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "type_replaced_with_allowed", field: "type", before: "multiple_choice", after: "single_choice" },
      { scope: "question", questionIndex: 0, rule: "single_choice_extra_correct_removed", field: "correctAnswers", before: ["A1", "B1"], after: ["A1"] },
    ]);
  });

  it("N10 extra questions truncated and questionCount recomputed", () => {
    const r = runTest("N10");
    expect(r.ok).toBe(true);
    expect(testScope(r.transformations)).toEqual([
      { scope: "test", rule: "questions_truncated_to_requested", field: "questions.length", before: 4, after: 2 },
      { scope: "test", rule: "question_count_recomputed", field: "questionCount", before: 4, after: 2 },
    ]);
  });

  it("N12 true_false options and answers coerced", () => {
    const ts = runTest("N12").transformations;
    expect(forQuestion(ts, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "true_false_options_canonicalized", field: "options", before: ["так", "ні"], after: ["true", "false"] },
      { scope: "question", questionIndex: 0, rule: "true_false_answer_coerced", field: "correctAnswers", before: ["True"], after: ["true"] },
    ]);
    expect(forQuestion(ts, 1)).toEqual([
      { scope: "question", questionIndex: 1, rule: "true_false_answer_coerced", field: "correctAnswers", before: ["хибно"], after: ["false"] },
    ]);
    expect(forQuestion(ts, 3)).toEqual([]);
    expect(forQuestion(ts, 4)).toEqual([
      { scope: "question", questionIndex: 4, rule: "true_false_options_canonicalized", field: "options", before: [], after: ["true", "false"] },
      { scope: "question", questionIndex: 4, rule: "true_false_answer_coerced", field: "correctAnswers", before: ["Правда"], after: ["true"] },
    ]);
  });

  it("N13 short_answer options cleared and extra answers removed", () => {
    const r = runTest("N13");
    expect(forQuestion(r.transformations, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "short_answer_options_cleared", field: "options", before: ["Київ", "Львів"], after: [] },
      { scope: "question", questionIndex: 0, rule: "short_answer_extra_answers_removed", field: "correctAnswers", before: ["Київ", "Kyiv"], after: ["Київ"] },
    ]);
  });

  it("N15b/N15c title and topic unification", () => {
    expect(testScope(runTest("N15b").transformations)).toEqual([
      { scope: "test", rule: "title_topic_unified", field: "title,topic", before: { title: "", topic: "" }, after: { title: "Історія України", topic: "Історія України" } },
    ]);
    expect(testScope(runTest("N15c").transformations)).toEqual([
      { scope: "test", rule: "title_topic_unified", field: "title,topic", before: { title: "Тест: Козаччина", topic: "Козаччина" }, after: { title: "Козаччина", topic: "Козаччина" } },
    ]);
  });

  it("N16 questionTypes and questionCount recomputed", () => {
    expect(testScope(runTest("N16").transformations)).toEqual([
      { scope: "test", rule: "question_types_recomputed", field: "questionTypes", before: undefined, after: ["single_choice"] },
      { scope: "test", rule: "question_count_recomputed", field: "questionCount", before: 7, after: 2 },
    ]);
  });

  it("N17 missing explanation and description defaulted", () => {
    const ts = runTest("N17").transformations;
    expect(forQuestion(ts, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "explanation_defaulted", field: "explanation", before: undefined, after: "" },
    ]);
    expect(testScope(ts)).toEqual([
      { scope: "test", rule: "description_defaulted", field: "description", before: undefined, after: "" },
    ]);
  });

  it("N22 multiple_choice keeps only answers present in options", () => {
    expect(forQuestion(runTest("N22").transformations, 0)).toEqual([
      { scope: "question", questionIndex: 0, rule: "correct_answer_not_in_options_removed", field: "correctAnswers", before: ["A", "X", "C", "Y"], after: ["A", "C"] },
    ]);
  });

  it("N07 failure keeps transformations recorded before the error", () => {
    const r = runTest("N07");
    expect(r.ok).toBe(false);
    expect(!r.ok && (r.error as Error).message).toBe(
      "Для питання «Питання 1?…» не вказано правильну відповідь серед варіантів.",
    );
    expect(r.transformations).toEqual([
      { scope: "question", questionIndex: 0, rule: "correct_answer_not_in_options_removed", field: "correctAnswers", before: ["Z1"], after: [] },
    ]);
  });

  it("N19 schema failure returns the ZodError and no transformations", () => {
    const r = runTest("N19");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toBeInstanceOf(ZodError);
    expect(r.transformations).toEqual([]);
  });
});

describe("transformations: regenerated questions", () => {
  it("R01 clean questions record nothing", () => {
    expect(runQuestions("R01")).toMatchObject({ ok: true, transformations: [] });
  });

  it("R03 type replacement and trim keep the original questionIndex", () => {
    const r = runQuestions("R03");
    expect(r.ok).toBe(true);
    expect(r.transformations).toEqual([
      { scope: "question", questionIndex: 1, rule: "type_replaced_with_allowed", field: "type", before: "multiple_choice", after: "single_choice" },
      { scope: "question", questionIndex: 1, rule: "text_trimmed", field: "text", before: " Питання 2? ", after: "Питання 2?" },
      { scope: "question", questionIndex: 1, rule: "single_choice_extra_correct_removed", field: "correctAnswers", before: ["A2", "B2"], after: ["A2"] },
    ]);
  });

  it("R02 count mismatch fails before any question is normalized", () => {
    const r = runQuestions("R02");
    expect(r.ok).toBe(false);
    expect(!r.ok && (r.error as Error).message).toBe(
      "Модель повернула 3 питань замість 2. Спробуй ще раз.",
    );
    expect(r.transformations).toEqual([]);
  });
});

describe("transformation invariants (all fixtures)", () => {
  const all = [
    ...NORMALIZE_TEST_FIXTURES.map((f) => ({
      id: f.id,
      raw: f.raw,
      run: () => normalizeAiJsonToCreatePayloadDetailed(f.raw, f.hints),
    })),
    ...NORMALIZE_QUESTIONS_FIXTURES.map((f) => ({
      id: f.id,
      raw: f.raw,
      run: () =>
        normalizeRegeneratedQuestionsJsonDetailed(
          f.raw,
          f.expectedCount,
          f.allowedTypes,
        ),
    })),
  ];

  it.each(all)("$id: never throws, records only real changes, valid indices", ({ raw, run }) => {
    const result = run();
    const rawQuestions =
      raw && typeof raw === "object" && Array.isArray((raw as { questions?: unknown }).questions)
        ? ((raw as { questions: unknown[] }).questions)
        : [];

    for (const t of result.transformations) {
      expect(JSON.stringify(t.before)).not.toBe(JSON.stringify(t.after));
      if (t.scope === "question") {
        expect(t.questionIndex).toBeGreaterThanOrEqual(0);
        expect(t.questionIndex).toBeLessThan(rawQuestions.length);
      } else {
        expect(t.questionIndex).toBeUndefined();
      }
    }
  });
});
