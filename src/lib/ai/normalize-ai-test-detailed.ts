import { createTestSchema } from "@/lib/validations/test";
import type {
  CreateTestPayload,
  Difficulty,
  Question,
  QuestionType,
} from "@/types/test";
import { z } from "zod";

export type NormalizationRule =
  | "title_topic_unified"
  | "description_trimmed"
  | "description_defaulted"
  | "question_types_recomputed"
  | "question_count_recomputed"
  | "questions_truncated_to_requested"
  | "id_generated"
  | "id_trimmed"
  | "type_replaced_with_allowed"
  | "text_trimmed"
  | "options_trimmed"
  | "empty_options_removed"
  | "duplicate_options_removed"
  | "correct_answers_trimmed"
  | "empty_correct_answers_removed"
  | "correct_answer_not_in_options_removed"
  | "single_choice_extra_correct_removed"
  | "true_false_options_canonicalized"
  | "true_false_answer_coerced"
  | "short_answer_options_cleared"
  | "short_answer_extra_answers_removed"
  | "explanation_defaulted"
  | "explanation_trimmed";

export type NormalizationTransformation = {
  scope: "test" | "question";
  /** Позиція в масиві questions сирого JSON моделі */
  questionIndex?: number;
  rule: NormalizationRule;
  field: string;
  /** Значення на цьому кроці нормалізації до зміни */
  before?: unknown;
  after?: unknown;
};

export type NormalizeAiHints = {
  topic: string;
  difficulty: Difficulty;
  questionCount: number;
  questionTypes: QuestionType[];
};

/** `error` — оригінальний об'єкт помилки без змін (ZodError або Error) */
export type NormalizeTestResult =
  | {
      ok: true;
      payload: CreateTestPayload;
      transformations: NormalizationTransformation[];
    }
  | {
      ok: false;
      error: unknown;
      transformations: NormalizationTransformation[];
    };

export type NormalizeQuestionsResult =
  | {
      ok: true;
      questions: Question[];
      transformations: NormalizationTransformation[];
    }
  | {
      ok: false;
      error: unknown;
      transformations: NormalizationTransformation[];
    };

type Recorder = (t: NormalizationTransformation) => void;

const looseQuestionSchema = z.object({
  id: z.string().optional(),
  type: z.enum([
    "single_choice",
    "multiple_choice",
    "true_false",
    "short_answer",
  ]),
  text: z.string(),
  options: z.array(z.string()).optional(),
  correctAnswers: z.array(z.string()),
  explanation: z.string().optional(),
});

const looseTestSchema = z.object({
  title: z.string(),
  topic: z.string(),
  description: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  questionTypes: z.array(z.string()).optional(),
  questionCount: z.number().optional(),
  questions: z.array(looseQuestionSchema),
});

const looseQuestionsOnlySchema = z.object({
  questions: z.array(looseQuestionSchema),
});

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function pickType(
  raw: QuestionType,
  allowed: QuestionType[],
): QuestionType {
  if (allowed.includes(raw)) {
    return raw;
  }
  return allowed[0]!;
}

function normalizeQuestion(
  q: z.infer<typeof looseQuestionSchema>,
  index: number,
  allowedTypes: QuestionType[],
  record: Recorder,
): Question {
  const change = (
    rule: NormalizationRule,
    field: string,
    before: unknown,
    after: unknown,
  ) => {
    if (!sameValue(before, after)) {
      record({ scope: "question", questionIndex: index, rule, field, before, after });
    }
  };

  const type = pickType(q.type, allowedTypes);
  change("type_replaced_with_allowed", "type", q.type, type);

  const trimmedId = q.id?.trim();
  const id = trimmedId || `q_${Date.now()}_${index}`;
  if (!trimmedId) {
    record({
      scope: "question",
      questionIndex: index,
      rule: "id_generated",
      field: "id",
      before: q.id,
      after: id,
    });
  } else {
    change("id_trimmed", "id", q.id, id);
  }

  const text = q.text.trim();
  change("text_trimmed", "text", q.text, text);

  const rawOptions = q.options ?? [];
  const trimmedOptions = rawOptions.map((o) => o.trim());
  change("options_trimmed", "options", rawOptions, trimmedOptions);
  let options = trimmedOptions.filter(Boolean);
  change("empty_options_removed", "options", trimmedOptions, options);

  const trimmedAnswers = q.correctAnswers.map((a) => a.trim());
  change("correct_answers_trimmed", "correctAnswers", q.correctAnswers, trimmedAnswers);
  let correctAnswers = trimmedAnswers.filter(Boolean);
  change("empty_correct_answers_removed", "correctAnswers", trimmedAnswers, correctAnswers);

  const explanation = q.explanation?.trim() ?? "";
  if (q.explanation === undefined) {
    change("explanation_defaulted", "explanation", q.explanation, explanation);
  } else {
    change("explanation_trimmed", "explanation", q.explanation, explanation);
  }

  if (type === "short_answer") {
    change("short_answer_options_cleared", "options", options, []);
    options = [];
    correctAnswers = correctAnswers.filter(Boolean);
    if (correctAnswers.length === 0) {
      throw new Error(
        `Немає правильної відповіді для короткої відповіді: «${text.slice(0, 48)}…»`,
      );
    }
    const firstOnly = [correctAnswers[0]!];
    change("short_answer_extra_answers_removed", "correctAnswers", correctAnswers, firstOnly);
    correctAnswers = firstOnly;
  } else if (type === "true_false") {
    const canonicalOptions = ["true", "false"];
    change("true_false_options_canonicalized", "options", options, canonicalOptions);
    options = canonicalOptions;
    const raw = correctAnswers[0] ?? "";
    const ca = raw.toLowerCase();
    const coerced =
      ca === "false" || /хибн|неправд|^ні$|^no$/i.test(raw.trim())
        ? ["false"]
        : ["true"];
    change("true_false_answer_coerced", "correctAnswers", correctAnswers, coerced);
    correctAnswers = coerced;
  } else {
    const uniqueOptions = [...new Set(options)];
    change("duplicate_options_removed", "options", options, uniqueOptions);
    options = uniqueOptions;
    const inOptions = correctAnswers.filter((c) => options.includes(c));
    change(
      "correct_answer_not_in_options_removed",
      "correctAnswers",
      correctAnswers,
      inOptions,
    );
    correctAnswers = inOptions;
    if (type === "single_choice") {
      const single = correctAnswers.length > 0 ? [correctAnswers[0]!] : [];
      change(
        "single_choice_extra_correct_removed",
        "correctAnswers",
        correctAnswers,
        single,
      );
      correctAnswers = single;
    }
  }

  return {
    id,
    type,
    text,
    options,
    correctAnswers,
    explanation,
  };
}

function assertQuestionsStructure(questions: Question[]) {
  for (const q of questions) {
    if (q.type === "short_answer") {
      continue;
    }
    if (q.type === "true_false") {
      if (!["true", "false"].includes(q.correctAnswers[0] ?? "")) {
        throw new Error("Некоректні дані для питання типу правда/хибність.");
      }
      continue;
    }
    if (q.options.length < 2) {
      throw new Error(
        `Питання «${q.text.slice(0, 40)}…» має замало варіантів відповіді.`,
      );
    }
    if (q.correctAnswers.length === 0) {
      throw new Error(
        `Для питання «${q.text.slice(0, 40)}…» не вказано правильну відповідь серед варіантів.`,
      );
    }
  }
}

export function normalizeRegeneratedQuestionsJsonDetailed(
  raw: unknown,
  expectedCount: number,
  allowedTypes: QuestionType[],
): NormalizeQuestionsResult {
  const transformations: NormalizationTransformation[] = [];
  const record: Recorder = (t) => transformations.push(t);

  try {
    const parsed = looseQuestionsOnlySchema.parse(raw);
    if (parsed.questions.length !== expectedCount) {
      throw new Error(
        `Модель повернула ${parsed.questions.length} питань замість ${expectedCount}. Спробуй ще раз.`,
      );
    }
    const questions = parsed.questions.map((q, i) =>
      normalizeQuestion(q, i, allowedTypes, record),
    );

    assertQuestionsStructure(questions);

    return { ok: true, questions, transformations };
  } catch (error) {
    return { ok: false, error, transformations };
  }
}

export function normalizeAiJsonToCreatePayloadDetailed(
  raw: unknown,
  hints: NormalizeAiHints,
): NormalizeTestResult {
  const transformations: NormalizationTransformation[] = [];
  const record: Recorder = (t) => transformations.push(t);
  const changeTest = (
    rule: NormalizationRule,
    field: string,
    before: unknown,
    after: unknown,
  ) => {
    if (!sameValue(before, after)) {
      record({ scope: "test", rule, field, before, after });
    }
  };

  try {
    const parsed = looseTestSchema.parse(raw);

    let questions = parsed.questions.map((q, i) =>
      normalizeQuestion(q, i, hints.questionTypes, record),
    );

    if (questions.length > hints.questionCount) {
      changeTest(
        "questions_truncated_to_requested",
        "questions.length",
        questions.length,
        hints.questionCount,
      );
      questions = questions.slice(0, hints.questionCount);
    }

    if (questions.length < hints.questionCount) {
      throw new Error(
        `Модель повернула лише ${questions.length} питань з ${hints.questionCount}. Спробуй ще раз або зменш кількість.`,
      );
    }

    assertQuestionsStructure(questions);

    const typesUsed: QuestionType[] = [
      ...new Set(questions.map((q) => q.type)),
    ] as QuestionType[];

    const canonical = (
      parsed.topic.trim() ||
      parsed.title.trim() ||
      hints.topic
    ).trim();
    changeTest(
      "title_topic_unified",
      "title,topic",
      { title: parsed.title, topic: parsed.topic },
      { title: canonical, topic: canonical },
    );

    const description = (parsed.description ?? "").trim();
    if (parsed.description === undefined) {
      changeTest("description_defaulted", "description", parsed.description, description);
    } else {
      changeTest("description_trimmed", "description", parsed.description, description);
    }

    const questionTypes =
      typesUsed.length > 0 ? typesUsed : hints.questionTypes;
    changeTest(
      "question_types_recomputed",
      "questionTypes",
      parsed.questionTypes,
      questionTypes,
    );
    changeTest(
      "question_count_recomputed",
      "questionCount",
      parsed.questionCount,
      questions.length,
    );

    const payload: CreateTestPayload = {
      title: canonical,
      topic: canonical,
      description,
      difficulty: parsed.difficulty,
      questionTypes,
      questionCount: questions.length,
      questions,
      sourceType: "ai",
    };

    return {
      ok: true,
      payload: createTestSchema.parse(payload),
      transformations,
    };
  } catch (error) {
    return { ok: false, error, transformations };
  }
}
