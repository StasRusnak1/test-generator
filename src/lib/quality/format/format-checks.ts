/**
 * format-checks@1 і format-checks@2 — точні набори перевірок S_format
 * (docs/quality-analysis.md §5, §5.1, §6.1). Чиста функція: оцінює лише сирий текст
 * відповіді LLM і запитаний контракт.
 *
 * - @1: F01–F21 (поведінка збережена для відтворюваності);
 * - @2: F01–F21 + F22 (точні дублікати текстів питань).
 *
 * Тлумачення (§5.1):
 * - застосовність визначається лише запитаними типами (D26);
 * - якщо `questions` не є непорожнім масивом, перевірки над питаннями не проходять (R1);
 * - F12: id порівнюються після trim (R2);
 * - F22: тексти порівнюються після trim, з урахуванням регістру (R5).
 */
import { parseJsonFromLlmOutputDetailed } from "@/lib/ai/parse-llm-json";
import type {
  FormatCheckId,
  FormatCheckResult,
  FormatChecksVersion,
  FormatDetails,
} from "@/lib/quality/types";

export const FORMAT_CHECKS_V1 = { id: "format-checks", version: 1 } as const;
export const FORMAT_CHECKS_V2 = { id: "format-checks", version: 2 } as const;

export type FormatContract = {
  questionCount: number;
  questionTypes: string[];
  difficulty: string;
};

export type FormatEvaluation = FormatDetails & { value: number };

const CHECK_NAMES: Record<FormatCheckId, string> = {
  F01: "non_empty_response",
  F02: "strict_json_output",
  F03: "title_valid",
  F04: "topic_valid",
  F05: "description_valid",
  F06: "difficulty_matches",
  F07: "question_count_field_matches",
  F08: "question_types_field_valid",
  F09: "questions_is_array",
  F10: "questions_length_matches",
  F11: "question_items_are_objects",
  F12: "question_ids_valid_unique",
  F13: "question_types_allowed",
  F14: "question_texts_valid",
  F15: "explanations_valid",
  F16: "choice_options_count",
  F17: "choice_options_distinct_non_empty",
  F18: "single_choice_correct_answer",
  F19: "multiple_choice_correct_answers",
  F20: "true_false_canonical",
  F21: "short_answer_canonical",
  F22: "question_texts_distinct",
};

const CHECK_IDS_V1: FormatCheckId[] = [
  "F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08", "F09", "F10", "F11",
  "F12", "F13", "F14", "F15", "F16", "F17", "F18", "F19", "F20", "F21",
];

const CHECK_IDS: Record<FormatChecksVersion, FormatCheckId[]> = {
  1: CHECK_IDS_V1,
  2: [...CHECK_IDS_V1, "F22"],
};

type Item = Record<string, unknown>;

function isObject(v: unknown): v is Item {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

function deepEqualStrings(a: unknown, b: string[]): boolean {
  return (
    Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i])
  );
}

/** Застосовність за запитаним контрактом (D26) */
function applicability(requested: Set<string>): Record<FormatCheckId, boolean> {
  const choice = requested.has("single_choice") || requested.has("multiple_choice");
  const result = {} as Record<FormatCheckId, boolean>;
  for (const id of CHECK_IDS[2]) {
    result[id] = true;
  }
  result.F16 = choice;
  result.F17 = choice;
  result.F18 = requested.has("single_choice");
  result.F19 = requested.has("multiple_choice");
  result.F20 = requested.has("true_false");
  result.F21 = requested.has("short_answer");
  return result;
}

type ItemOutcome = { passed: boolean; failingItems: number[]; note?: string };

/** Перевірка «кожне оцінюване питання …» над вибраними позиціями */
function overItems(
  items: unknown,
  positions: number[] | null,
  predicate: (item: unknown) => boolean,
): ItemOutcome {
  if (!Array.isArray(items) || items.length === 0) {
    return { passed: false, failingItems: [], note: "questions_not_non_empty_array" };
  }
  const evaluated = positions ?? items.map((_, i) => i);
  if (evaluated.length === 0) {
    return { passed: true, failingItems: [], note: "no_items_declare_type" };
  }
  const failingItems = evaluated.filter((i) => !predicate(items[i]));
  return { passed: failingItems.length === 0, failingItems };
}

const optionsCount = (item: unknown) =>
  isObject(item) &&
  isStringArray(item.options) &&
  item.options.length >= 3 &&
  item.options.length <= 5;

const optionsDistinctNonEmpty = (item: unknown) => {
  if (!isObject(item) || !isStringArray(item.options)) {
    return false;
  }
  const normalized = item.options.map((o) => o.trim().toLowerCase());
  return (
    normalized.every((o) => o.length > 0) &&
    new Set(normalized).size === normalized.length
  );
};

const singleChoiceAnswer = (item: unknown) =>
  isObject(item) &&
  isStringArray(item.options) &&
  isStringArray(item.correctAnswers) &&
  item.correctAnswers.length === 1 &&
  item.options.includes(item.correctAnswers[0]!);

const multipleChoiceAnswers = (item: unknown) => {
  if (
    !isObject(item) ||
    !isStringArray(item.options) ||
    !isStringArray(item.correctAnswers) ||
    item.correctAnswers.length === 0
  ) {
    return false;
  }
  const options = item.options;
  const answers = item.correctAnswers;
  return (
    new Set(answers).size === answers.length &&
    answers.every((a) => options.includes(a))
  );
};

const trueFalseCanonical = (item: unknown) =>
  isObject(item) &&
  deepEqualStrings(item.options, ["true", "false"]) &&
  (deepEqualStrings(item.correctAnswers, ["true"]) ||
    deepEqualStrings(item.correctAnswers, ["false"]));

const shortAnswerCanonical = (item: unknown) =>
  isObject(item) &&
  deepEqualStrings(item.options, []) &&
  Array.isArray(item.correctAnswers) &&
  item.correctAnswers.length === 1 &&
  isNonEmptyString(item.correctAnswers[0]);

export function evaluateFormatChecks(
  rawText: string | null | undefined,
  contract: FormatContract,
  version: FormatChecksVersion,
): FormatEvaluation {
  const text = rawText ?? "";
  const trimmed = text.trim();
  const requested = new Set(contract.questionTypes);
  const applicable = applicability(requested);
  const results = new Map<FormatCheckId, Omit<FormatCheckResult, "id" | "name" | "applicable">>();

  results.set("F01", { passed: trimmed.length > 0 });
  let strictObject = false;
  try {
    strictObject = isObject(JSON.parse(trimmed));
  } catch {}
  results.set("F02", { passed: strictObject });

  // Об'єкт, який відновлює застосунок (whole → code fence → brace slice)
  const parsed = parseJsonFromLlmOutputDetailed(text);
  const root = parsed.ok && isObject(parsed.value) ? parsed.value : null;

  if (root) {
    const N = contract.questionCount;
    const items = root.questions;
    const set = (id: FormatCheckId, outcome: ItemOutcome | boolean) => {
      results.set(id, typeof outcome === "boolean" ? { passed: outcome } : outcome);
    };

    set("F03", isNonEmptyString(root.title));
    set("F04", isNonEmptyString(root.topic));
    set("F05", isNonEmptyString(root.description));
    set("F06", root.difficulty === contract.difficulty);
    set("F07", typeof root.questionCount === "number" && root.questionCount === N);
    set(
      "F08",
      isStringArray(root.questionTypes) &&
        root.questionTypes.length > 0 &&
        root.questionTypes.every((t) => requested.has(t)),
    );
    set("F09", Array.isArray(items));
    set("F10", Array.isArray(items) && items.length === N);

    set("F11", overItems(items, null, isObject));

    const ids = new Map<string, number>();
    set(
      "F12",
      overItems(items, null, (item) => {
        if (!isObject(item) || !isNonEmptyString(item.id)) {
          return false;
        }
        const key = item.id.trim();
        const seen = ids.get(key) ?? 0;
        ids.set(key, seen + 1);
        return seen === 0;
      }),
    );
    set(
      "F13",
      overItems(items, null, (item) =>
        isObject(item) && typeof item.type === "string" && requested.has(item.type),
      ),
    );
    set("F14", overItems(items, null, (item) => isObject(item) && isNonEmptyString(item.text)));
    set(
      "F15",
      overItems(items, null, (item) => isObject(item) && isNonEmptyString(item.explanation)),
    );

    if (version >= 2) {
      // R5: точний дублікат — однаковий text після trim (з урахуванням регістру);
      // не проходять друга й наступні появи; порожні/нерядкові тексти — предмет F14
      const texts = new Set<string>();
      set(
        "F22",
        overItems(items, null, (item) => {
          if (!isObject(item) || !isNonEmptyString(item.text)) {
            return true;
          }
          const key = item.text.trim();
          if (texts.has(key)) {
            return false;
          }
          texts.add(key);
          return true;
        }),
      );
    }

    // Які позиції оцінює перевірка типу: один запитаний тип → усі; кілька → ті, що його декларують
    const singleType = requested.size === 1;
    const positionsFor = (types: string[]): number[] | null => {
      if (singleType || !Array.isArray(items)) {
        return null;
      }
      const wanted = types.filter((t) => requested.has(t));
      return items
        .map((item, i) => ({ item, i }))
        .filter(
          ({ item }) =>
            isObject(item) && typeof item.type === "string" && wanted.includes(item.type),
        )
        .map(({ i }) => i);
    };

    if (applicable.F16) {
      const choicePositions = positionsFor(["single_choice", "multiple_choice"]);
      set("F16", overItems(items, choicePositions, optionsCount));
      set("F17", overItems(items, choicePositions, optionsDistinctNonEmpty));
    }
    if (applicable.F18) {
      set("F18", overItems(items, positionsFor(["single_choice"]), singleChoiceAnswer));
    }
    if (applicable.F19) {
      set("F19", overItems(items, positionsFor(["multiple_choice"]), multipleChoiceAnswers));
    }
    if (applicable.F20) {
      set("F20", overItems(items, positionsFor(["true_false"]), trueFalseCanonical));
    }
    if (applicable.F21) {
      set("F21", overItems(items, positionsFor(["short_answer"]), shortAnswerCanonical));
    }
  }

  const checks: FormatCheckResult[] = CHECK_IDS[version].map((id) => {
    const base = { id, name: CHECK_NAMES[id], applicable: applicable[id] };
    if (!applicable[id]) {
      return { ...base, passed: null, note: "not_requested" };
    }
    const r = results.get(id);
    if (!r) {
      return { ...base, passed: null, note: "not_evaluated_failed_generation" };
    }
    return {
      ...base,
      passed: r.passed,
      ...(r.failingItems && r.failingItems.length > 0 ? { failingItems: r.failingItems } : {}),
      ...(r.note ? { note: r.note } : {}),
    };
  });

  const applicableCount = checks.filter((c) => c.applicable).length;
  const passedCount = checks.filter((c) => c.passed === true).length;
  const failedGeneration = root === null;

  return {
    failedGeneration,
    checks,
    passed: passedCount,
    applicable: applicableCount,
    // S1: неуспішна генерація → 0; інакше частка застосовних перевірок, що пройшли
    value: failedGeneration ? 0 : passedCount / applicableCount,
  };
}
