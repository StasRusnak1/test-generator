import { describe, expect, it } from "vitest";
import {
  evaluateFormatChecks,
  type FormatContract,
} from "@/lib/quality/format/format-checks";
import type { FormatCheckId, FormatChecksVersion } from "@/lib/quality/types";

const SINGLE: FormatContract = {
  questionCount: 2,
  questionTypes: ["single_choice"],
  difficulty: "medium",
};

function sc(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: `q${n}`,
    type: "single_choice",
    text: `Питання ${n}?`,
    options: [`A${n}`, `B${n}`, `C${n}`],
    correctAnswers: [`A${n}`],
    explanation: `Пояснення ${n}`,
    ...extra,
  };
}

function testJson(overrides: Record<string, unknown> = {}) {
  return {
    title: "Козацька доба",
    topic: "Козацька доба",
    description: "Опис",
    difficulty: "medium",
    questionTypes: ["single_choice"],
    questionCount: 2,
    questions: [sc(1), sc(2)],
    ...overrides,
  };
}

function run(raw: unknown, contract: FormatContract = SINGLE, version: FormatChecksVersion = 1) {
  const text = typeof raw === "string" ? raw : JSON.stringify(raw);
  return evaluateFormatChecks(text, contract, version);
}

function check(result: ReturnType<typeof run>, id: FormatCheckId) {
  return result.checks.find((c) => c.id === id)!;
}

function failing(result: ReturnType<typeof run>) {
  return result.checks.filter((c) => c.passed === false).map((c) => c.id);
}

const PRIMARY_SET: FormatCheckId[] = [
  "F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08", "F09",
  "F10", "F11", "F12", "F13", "F14", "F15", "F16", "F17", "F18",
];

describe("format-checks@1 (regression): primary single_choice contract", () => {
  it("conforming output passes F01–F18; F19–F21 not applicable", () => {
    const r = run(testJson());
    expect(r.failedGeneration).toBe(false);
    expect(r.checks.filter((c) => c.applicable).map((c) => c.id)).toEqual(PRIMARY_SET);
    expect(r).toMatchObject({ passed: 18, applicable: 18, value: 1 });
    for (const id of ["F19", "F20", "F21"] as const) {
      expect(check(r, id)).toMatchObject({ applicable: false, passed: null, note: "not_requested" });
    }
  });

  it.each([
    ["code fence", "```json\n" + JSON.stringify(testJson()) + "\n```"],
    ["surrounding prose", `Ось тест: ${JSON.stringify(testJson())} Готово.`],
  ])("%s: only F02 fails (17/18)", (_label, text) => {
    const r = run(text);
    expect(failing(r)).toEqual(["F02"]);
    expect(r.value).toBeCloseTo(17 / 18);
  });

  it("surrounding whitespace is still strict", () => {
    expect(failing(run(`\n  ${JSON.stringify(testJson())}  \n`))).toEqual([]);
  });

  it.each<[string, Record<string, unknown>, FormatCheckId[]]>([
    ["blank title", { title: "  " }, ["F03"]],
    ["missing topic", { topic: undefined }, ["F04"]],
    ["empty description", { description: "" }, ["F05"]],
    ["wrong difficulty", { difficulty: "hard" }, ["F06"]],
    ["questionCount as string", { questionCount: "2" }, ["F07"]],
    ["questionTypes with unrequested type", { questionTypes: ["single_choice", "true_false"] }, ["F08"]],
    ["empty questionTypes", { questionTypes: [] }, ["F08"]],
  ])("root: %s fails exactly %j", (_label, overrides, expected) => {
    expect(failing(run(testJson(overrides)))).toEqual(expected);
  });

  it("D26: an emitted true_false item fails F13 and is still evaluated by F16–F18; denominator stays 18", () => {
    const tf = { id: "q2", type: "true_false", text: "Т?", options: ["true", "false"], correctAnswers: ["true"], explanation: "e" };
    const r = run(testJson({ questions: [sc(1), tf] }));
    expect(r.applicable).toBe(18);
    expect(failing(r)).toEqual(["F13", "F16"]);
    expect(check(r, "F13").failingItems).toEqual([1]);
    expect(check(r, "F16").failingItems).toEqual([1]);
    expect(check(r, "F20")).toMatchObject({ applicable: false, passed: null });
  });

  it("D26: a non-choice item without options fails all single_choice structural checks", () => {
    const sa = { id: "q2", type: "short_answer", text: "Т?", correctAnswers: ["x"], explanation: "e" };
    const r = run(testJson({ questions: [sc(1), sa] }));
    expect(failing(r)).toEqual(["F13", "F16", "F17", "F18"]);
    expect(r.applicable).toBe(18);
  });

  it("extra items: F10 fails and item checks cover all items, including beyond N", () => {
    const r = run(testJson({ questions: [sc(1), sc(2), sc(3, { text: "" })] }));
    expect(failing(r)).toEqual(["F10", "F14"]);
    expect(check(r, "F14").failingItems).toEqual([2]);
  });

  it("fewer items than requested fails only F10", () => {
    expect(failing(run(testJson({ questions: [sc(1)] })))).toEqual(["F10"]);
  });

  it("empty questions array: no vacuous truth for item checks", () => {
    const r = run(testJson({ questions: [] }));
    expect(failing(r)).toEqual([
      "F10", "F11", "F12", "F13", "F14", "F15", "F16", "F17", "F18",
    ]);
    expect(check(r, "F11").note).toBe("questions_not_non_empty_array");
  });

  it("questions not an array: F09, F10 and every item check fail", () => {
    const r = run(testJson({ questions: { q1: sc(1) } }));
    expect(failing(r)).toEqual([
      "F09", "F10", "F11", "F12", "F13", "F14", "F15", "F16", "F17", "F18",
    ]);
    expect(r.value).toBeCloseTo(8 / 18);
  });

  it("F11: non-object item", () => {
    const r = run(testJson({ questions: [sc(1), "питання"] }));
    expect(check(r, "F11")).toMatchObject({ passed: false, failingItems: [1] });
  });

  it.each<[string, unknown[], number[]]>([
    ["duplicate ids", [sc(1), sc(2, { id: "q1" })], [1]],
    ["duplicate after trim", [sc(1), sc(2, { id: " q1 " })], [1]],
    ["blank id", [sc(1, { id: "  " }), sc(2)], [0]],
    ["missing id", [sc(1, { id: undefined }), sc(2)], [0]],
  ])("F12: %s", (_label, questions, failingItems) => {
    const r = run(testJson({ questions }));
    expect(failing(r)).toEqual(["F12"]);
    expect(check(r, "F12").failingItems).toEqual(failingItems);
  });

  it("F15: missing explanation", () => {
    expect(failing(run(testJson({ questions: [sc(1, { explanation: undefined }), sc(2)] })))).toEqual(["F15"]);
  });

  it.each<[string, Record<string, unknown>, FormatCheckId[]]>([
    ["2 options", { options: ["A1", "B1"] }, ["F16"]],
    ["6 options", { options: ["A1", "B1", "C1", "D1", "E1", "F1"] }, ["F16"]],
    ["duplicate options (case/trim-insensitive)", { options: ["A1", " a1", "C1"] }, ["F17"]],
    ["blank option", { options: ["A1", " ", "C1"] }, ["F17"]],
    ["non-string option", { options: ["A1", 2, "C1"] }, ["F16", "F17", "F18"]],
    ["answer with trailing space (exact match required)", { correctAnswers: ["A1 "] }, ["F18"]],
    ["two answers", { correctAnswers: ["A1", "B1"] }, ["F18"]],
    ["answer not among options", { correctAnswers: ["Z1"] }, ["F18"]],
    ["answers not an array", { correctAnswers: "A1" }, ["F18"]],
  ])("choice structure: %s", (_label, overrides, expected) => {
    expect(failing(run(testJson({ questions: [sc(1, overrides), sc(2)] })))).toEqual(expected);
  });
});

describe("format-checks@2: F22 exact duplicate question texts", () => {
  const run2 = (raw: unknown, contract: FormatContract = SINGLE) => run(raw, contract, 2);

  it("primary contract has a fixed denominator F01–F18 + F22 = 19", () => {
    const r = run2(testJson());
    expect(r.checks.map((c) => c.id)).toEqual([...PRIMARY_SET, "F19", "F20", "F21", "F22"]);
    expect(r.checks.filter((c) => c.applicable).map((c) => c.id)).toEqual([...PRIMARY_SET, "F22"]);
    expect(r).toMatchObject({ passed: 19, applicable: 19, value: 1 });
    expect(check(r, "F22").name).toBe("question_texts_distinct");
  });

  it.each<[string, string, string, boolean]>([
    ["identical", "Питання?", "Питання?", false],
    ["surrounding whitespace only", "  Питання?", "Питання?\n", false],
    ["different case", "Питання?", "питання?", true],
    ["different internal whitespace", "Питання  про Січ?", "Питання про Січ?", true],
    ["paraphrase (no semantic detection)", "Коли заснована Січ?", "Коли було засновано Січ?", true],
  ])("%s → F22 passed = %s", (_label, a, b, passes) => {
    const r = run2(testJson({ questions: [sc(1, { text: a }), sc(2, { text: b })] }));
    expect(check(r, "F22").passed).toBe(passes);
    if (!passes) {
      expect(check(r, "F22").failingItems).toEqual([1]);
      expect(r.value).toBeCloseTo(18 / 19, 12);
    }
  });

  it("flags every later occurrence, including items beyond N", () => {
    const r = run2(testJson({ questions: [sc(1), sc(2), sc(3, { text: "Питання 1?" }), sc(4, { text: "Питання 1?" })] }));
    expect(check(r, "F22")).toMatchObject({ passed: false, failingItems: [2, 3] });
  });

  it("blank or missing texts are left to F14, not counted as duplicates", () => {
    const r = run2(testJson({ questions: [sc(1, { text: " " }), sc(2, { text: "" })] }));
    expect(check(r, "F14").passed).toBe(false);
    expect(check(r, "F22").passed).toBe(true);
  });

  it("R1: empty questions array fails F22", () => {
    expect(check(run2(testJson({ questions: [] })), "F22")).toMatchObject({
      passed: false,
      note: "questions_not_non_empty_array",
    });
  });

  it("failed generation: F22 is not evaluated, S_format = 0", () => {
    const r = run2("не JSON");
    expect(r).toMatchObject({ failedGeneration: true, value: 0, applicable: 19 });
    expect(check(r, "F22")).toMatchObject({ passed: null, note: "not_evaluated_failed_generation" });
  });

  it("other contracts: F22 is always applicable", () => {
    const contract = { questionCount: 1, questionTypes: ["true_false"], difficulty: "medium" };
    const tf = { id: "q1", type: "true_false", text: "Т?", options: ["true", "false"], correctAnswers: ["true"], explanation: "e" };
    const r = run2(testJson({ questionTypes: ["true_false"], questionCount: 1, questions: [tf] }), contract);
    expect(r.applicable).toBe(17);
    expect(check(r, "F22").applicable).toBe(true);
  });

  it("@1 output is unchanged: no F22 entry and duplicates are not penalized", () => {
    const dup = testJson({ questions: [sc(1), sc(2, { text: "Питання 1?" })] });
    const r1 = run(dup, SINGLE, 1);
    expect(r1.checks).toHaveLength(21);
    expect(r1.checks.some((c) => c.id === "F22")).toBe(false);
    expect(r1).toMatchObject({ passed: 18, applicable: 18, value: 1 });
  });
});

describe("format-checks@1: failed generations (S1)", () => {
  it.each([
    ["empty", "", false],
    ["whitespace", "   \n", false],
    ["prose without JSON", "Вибачте, не можу.", true],
    ["truncated JSON", JSON.stringify(testJson()).slice(0, 40), true],
    ["top-level array", "[1, 2]", true],
    ["JSON string", '"рядок"', true],
  ])("%s → S_format = 0, only F01/F02 evaluated", (_label, text, f01) => {
    const r = run(text);
    expect(r.failedGeneration).toBe(true);
    expect(r.value).toBe(0);
    expect(r.applicable).toBe(18);
    expect(check(r, "F01").passed).toBe(f01);
    expect(check(r, "F02").passed).toBe(false);
    expect(check(r, "F03")).toMatchObject({ applicable: true, passed: null, note: "not_evaluated_failed_generation" });
    expect(r.passed).toBe(f01 ? 1 : 0);
  });

  it("null raw text is treated as empty", () => {
    const r = evaluateFormatChecks(null, SINGLE, 1);
    expect(r).toMatchObject({ failedGeneration: true, value: 0 });
  });
});

describe("format-checks@1: other contracts", () => {
  it("multiple requested types: checks over items declaring each type; vacuous pass when absent", () => {
    const contract = { questionCount: 1, questionTypes: ["single_choice", "true_false"], difficulty: "medium" };
    const r = run(testJson({ questionCount: 1, questions: [sc(1)] }), contract);
    expect(r.checks.filter((c) => c.applicable).map((c) => c.id)).toEqual([...PRIMARY_SET, "F20"]);
    expect(check(r, "F20")).toMatchObject({ passed: true, note: "no_items_declare_type" });
    expect(r.value).toBe(1);
  });

  it("multiple requested types: undeclared type fails F13 only; its check is not applicable", () => {
    const contract = { questionCount: 2, questionTypes: ["single_choice", "true_false"], difficulty: "medium" };
    const mc = sc(2, { type: "multiple_choice", correctAnswers: ["A2", "B2"] });
    const r = run(testJson({ questions: [sc(1), mc] }), contract);
    expect(failing(r)).toEqual(["F13"]);
    expect(check(r, "F19").applicable).toBe(false);
  });

  it("multiple requested types with empty questions still fail type checks", () => {
    const contract = { questionCount: 1, questionTypes: ["single_choice", "true_false"], difficulty: "medium" };
    const r = run(testJson({ questionCount: 1, questions: [] }), contract);
    expect(check(r, "F20").passed).toBe(false);
  });

  it("true_false only: F16–F19 not applicable; canonical form required", () => {
    const contract = { questionCount: 1, questionTypes: ["true_false"], difficulty: "medium" };
    const tf = { id: "q1", type: "true_false", text: "Т?", options: ["true", "false"], correctAnswers: ["True"], explanation: "e" };
    const r = run(testJson({ questionTypes: ["true_false"], questionCount: 1, questions: [tf] }), contract);
    expect(r.checks.filter((c) => c.applicable).map((c) => c.id)).toEqual([
      "F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08", "F09",
      "F10", "F11", "F12", "F13", "F14", "F15", "F20",
    ]);
    expect(failing(r)).toEqual(["F20"]);
  });

  it("multiple_choice: distinct answers present in options", () => {
    const contract = { questionCount: 1, questionTypes: ["multiple_choice"], difficulty: "medium" };
    const mc = (answers: string[]) =>
      testJson({ questionTypes: ["multiple_choice"], questionCount: 1, questions: [sc(1, { type: "multiple_choice", correctAnswers: answers })] });
    expect(failing(run(mc(["A1", "B1"]), contract))).toEqual([]);
    expect(failing(run(mc(["A1", "A1"]), contract))).toEqual(["F19"]);
    expect(failing(run(mc([]), contract))).toEqual(["F19"]);
  });

  it("short_answer: options must be [] and one non-empty answer", () => {
    const contract = { questionCount: 1, questionTypes: ["short_answer"], difficulty: "medium" };
    const sa = (extra: Record<string, unknown>) =>
      testJson({
        questionTypes: ["short_answer"],
        questionCount: 1,
        questions: [{ id: "q1", type: "short_answer", text: "Столиця?", options: [], correctAnswers: ["Київ"], explanation: "e", ...extra }],
      });
    expect(failing(run(sa({}), contract))).toEqual([]);
    expect(failing(run(sa({ options: ["Київ"] }), contract))).toEqual(["F21"]);
    expect(failing(run(sa({ correctAnswers: ["Київ", "Kyiv"] }), contract))).toEqual(["F21"]);
  });
});
