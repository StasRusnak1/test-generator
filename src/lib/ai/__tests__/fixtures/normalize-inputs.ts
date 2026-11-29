/** Розпарсений JSON від LLM + підказки для golden-тестів нормалізації. */
import type { Difficulty, QuestionType } from "@/types/test";

export type NormalizeHints = {
  topic: string;
  difficulty: Difficulty;
  questionCount: number;
  questionTypes: QuestionType[];
};

export type NormalizeTestFixture = {
  id: string;
  description: string;
  raw: unknown;
  hints: NormalizeHints;
};

export type NormalizeQuestionsFixture = {
  id: string;
  description: string;
  raw: unknown;
  expectedCount: number;
  allowedTypes: QuestionType[];
};

const SINGLE: QuestionType[] = ["single_choice"];

function hints(
  questionCount: number,
  questionTypes: QuestionType[] = SINGLE,
): NormalizeHints {
  return {
    topic: "Історія України",
    difficulty: "medium",
    questionCount,
    questionTypes,
  };
}

function sc(n: number) {
  return {
    id: `q${n}`,
    type: "single_choice",
    text: `Питання ${n}?`,
    options: [`A${n}`, `B${n}`, `C${n}`],
    correctAnswers: [`A${n}`],
    explanation: `Пояснення ${n}`,
  };
}

function test(questions: unknown[], extra: Record<string, unknown> = {}) {
  return {
    title: "Історія України",
    topic: "Історія України",
    description: "Тест з історії",
    difficulty: "medium",
    questionTypes: ["single_choice"],
    questionCount: questions.length,
    questions,
    ...extra,
  };
}

export const NORMALIZE_TEST_FIXTURES: NormalizeTestFixture[] = [
  {
    id: "N01",
    description: "fully conforming single_choice, title equals topic",
    raw: test([sc(1), sc(2), sc(3)]),
    hints: hints(3),
  },
  {
    id: "N02",
    description: "whitespace in id, text, options, answers, explanation, description",
    raw: test(
      [
        {
          id: "  q1 ",
          type: "single_choice",
          text: "  Питання 1?  ",
          options: [" A1", "B1 ", "C1"],
          correctAnswers: [" A1 "],
          explanation: " Пояснення 1 ",
        },
        sc(2),
      ],
      { description: "  Тест з історії  " },
    ),
    hints: hints(2),
  },
  {
    id: "N03",
    description: "missing and blank ids",
    raw: test([
      { ...sc(1), id: undefined },
      { ...sc(2), id: "   " },
    ]),
    hints: hints(2),
  },
  {
    id: "N04",
    description: "empty option and duplicate options",
    raw: test([
      { ...sc(1), options: ["A1", "", "B1", "A1", "C1", "  "] },
      sc(2),
    ]),
    hints: hints(2),
  },
  {
    id: "N05",
    description: "one correct answer not among options, another valid; empty answer",
    raw: test([
      { ...sc(1), correctAnswers: ["Z1", "", "A1"] },
      sc(2),
    ]),
    hints: hints(2),
  },
  {
    id: "N06",
    description: "single_choice with two valid correct answers",
    raw: test([{ ...sc(1), correctAnswers: ["B1", "A1"] }, sc(2)]),
    hints: hints(2),
  },
  {
    id: "N07",
    description: "single_choice without a correct answer among options",
    raw: test([{ ...sc(1), correctAnswers: ["Z1"] }, sc(2)]),
    hints: hints(2),
  },
  {
    id: "N08",
    description: "fewer than 2 options after dedupe",
    raw: test([{ ...sc(1), options: ["A1", "A1", " "] }, sc(2)]),
    hints: hints(2),
  },
  {
    id: "N09",
    description: "emitted multiple_choice while only single_choice is allowed",
    raw: test([
      { ...sc(1), type: "multiple_choice", correctAnswers: ["A1", "B1"] },
      sc(2),
    ]),
    hints: hints(2),
  },
  {
    id: "N10",
    description: "more questions than requested",
    raw: test([sc(1), sc(2), sc(3), sc(4)]),
    hints: hints(2),
  },
  {
    id: "N11",
    description: "fewer questions than requested",
    raw: test([sc(1)]),
    hints: hints(3),
  },
  {
    id: "N12",
    description: "true_false answer and option variants",
    raw: test(
      [
        { id: "q1", type: "true_false", text: "Т1", options: ["так", "ні"], correctAnswers: ["True"], explanation: "e" },
        { id: "q2", type: "true_false", text: "Т2", options: ["true", "false"], correctAnswers: ["хибно"], explanation: "e" },
        { id: "q3", type: "true_false", text: "Т3", options: [], correctAnswers: ["no"], explanation: "e" },
        { id: "q4", type: "true_false", text: "Т4", options: ["true", "false"], correctAnswers: ["false"], explanation: "e" },
        { id: "q5", type: "true_false", text: "Т5", correctAnswers: ["Правда"], explanation: "e" },
      ],
      { questionTypes: ["true_false"] },
    ),
    hints: hints(5, ["true_false"]),
  },
  {
    id: "N13",
    description: "short_answer with options and several answers",
    raw: test(
      [
        { id: "q1", type: "short_answer", text: "Столиця?", options: ["Київ", "Львів"], correctAnswers: ["Київ", "Kyiv"], explanation: "e" },
      ],
      { questionTypes: ["short_answer"] },
    ),
    hints: hints(1, ["short_answer"]),
  },
  {
    id: "N14",
    description: "short_answer without an answer",
    raw: test(
      [{ id: "q1", type: "short_answer", text: "Столиця?", options: [], correctAnswers: ["  "], explanation: "e" }],
      { questionTypes: ["short_answer"] },
    ),
    hints: hints(1, ["short_answer"]),
  },
  {
    id: "N15a",
    description: "empty topic falls back to title",
    raw: test([sc(1)], { title: "Козацька доба", topic: "   " }),
    hints: hints(1),
  },
  {
    id: "N15b",
    description: "empty topic and title fall back to hints.topic",
    raw: test([sc(1)], { title: "", topic: "" }),
    hints: hints(1),
  },
  {
    id: "N15c",
    description: "title differs from topic",
    raw: test([sc(1)], { title: "Тест: Козаччина", topic: "Козаччина" }),
    hints: hints(1),
  },
  {
    id: "N16",
    description: "missing questionTypes and wrong questionCount",
    raw: test([sc(1), sc(2)], { questionTypes: undefined, questionCount: 7 }),
    hints: hints(2),
  },
  {
    id: "N17",
    description: "missing description and explanation",
    raw: test([{ ...sc(1), explanation: undefined }], { description: undefined }),
    hints: hints(1),
  },
  {
    id: "N18",
    description: "unknown extra keys are stripped",
    raw: test([{ ...sc(1), difficultyLevel: "hard" }], { author: "LLM" }),
    hints: hints(1),
  },
  {
    id: "N19",
    description: "missing title",
    raw: test([sc(1)], { title: undefined }),
    hints: hints(1),
  },
  {
    id: "N20",
    description: "unknown question type",
    raw: test([{ ...sc(1), type: "essay" }]),
    hints: hints(1),
  },
  {
    id: "N21a",
    description: "root is an array",
    raw: [sc(1)],
    hints: hints(1),
  },
  {
    id: "N21b",
    description: "root is null",
    raw: null,
    hints: hints(1),
  },
  {
    id: "N22",
    description: "multiple_choice allowed: mixed valid and invalid answers",
    raw: test(
      [
        {
          id: "q1",
          type: "multiple_choice",
          text: "Оберіть усі правильні",
          options: ["A", "B", "C", "D"],
          correctAnswers: ["A", "X", "C", "Y"],
          explanation: "e",
        },
      ],
      { questionTypes: ["multiple_choice"] },
    ),
    hints: hints(1, ["multiple_choice"]),
  },
];

export const NORMALIZE_QUESTIONS_FIXTURES: NormalizeQuestionsFixture[] = [
  {
    id: "R01",
    description: "correct count, clean",
    raw: { questions: [sc(1), sc(2)] },
    expectedCount: 2,
    allowedTypes: SINGLE,
  },
  {
    id: "R02",
    description: "count mismatch",
    raw: { questions: [sc(1), sc(2), sc(3)] },
    expectedCount: 2,
    allowedTypes: SINGLE,
  },
  {
    id: "R03",
    description: "trims and a type replacement",
    raw: {
      questions: [
        sc(1),
        { ...sc(2), type: "multiple_choice", text: " Питання 2? ", correctAnswers: ["A2", "B2"] },
      ],
    },
    expectedCount: 2,
    allowedTypes: SINGLE,
  },
  {
    id: "R04",
    description: "missing questions key",
    raw: { items: [sc(1)] },
    expectedCount: 1,
    allowedTypes: SINGLE,
  },
  {
    id: "R05",
    description: "too few options",
    raw: { questions: [{ ...sc(1), options: ["A1"] }] },
    expectedCount: 1,
    allowedTypes: SINGLE,
  },
];
