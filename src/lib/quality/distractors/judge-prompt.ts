/**
 * distractor-judge@1 — зафіксований шаблон промпту судді дистракторів (docs/quality-analysis.md §6.4.4).
 * Будь-яка зміна тексту змінює DISTRACTOR_JUDGE_PROMPT_SHA256, а отже й configHash.
 * Інструкції англійською — дослівно за визначеннями методології; зміст тесту — мовою оригіналу.
 */
import { sha256 } from "@/lib/utils/hash";

export const DISTRACTOR_JUDGE_PROMPT_VERSION = "distractor-judge@1";

export const DISTRACTOR_JUDGE_SYSTEM_PROMPT = `You are a strict evaluator of distractors (incorrect answer options) in single-choice test questions. Respond with JSON only. Do not include explanations, reasoning or any text outside the JSON object.`;

export const DISTRACTOR_JUDGE_USER_TEMPLATE = `Evaluate every distractor of the question below.

Definitions:
- validIncorrect: true only when the option is clearly NOT a correct answer to the question according to the supplied source context. If the source does not provide enough evidence to establish that it is incorrect, return false.
- languageOk: true only when the option is grammatically acceptable and contextually compatible with the question stem. Do not use factual correctness when deciding languageOk.

Source context:
"""
{{sourceChunk}}
"""

Question:
{{question}}

Correct option (index {{correctIndex}}):
{{correctOption}}

Distractors:
{{distractors}}

Return exactly this JSON structure, with exactly one entry for every distractor index listed above and no other indices or keys:
{"distractors":[{"index":<option index>,"validIncorrect":<true or false>,"languageOk":<true or false>}]}`;

export const DISTRACTOR_JUDGE_PROMPT_SHA256 = sha256(
  JSON.stringify({
    system: DISTRACTOR_JUDGE_SYSTEM_PROMPT,
    user: DISTRACTOR_JUDGE_USER_TEMPLATE,
  }),
);

export type JudgeInput = {
  question: string;
  correct: { index: number; text: string };
  distractors: { index: number; text: string }[];
  sourceChunk: string;
};

/** Однопрохідна підстановка: вміст тесту не може підмінити інші плейсхолдери */
export function buildJudgeUserMessage(input: JudgeInput): string {
  const values: Record<string, string> = {
    sourceChunk: input.sourceChunk,
    question: input.question,
    correctIndex: String(input.correct.index),
    correctOption: input.correct.text,
    distractors: input.distractors
      .map((d) => `- index ${d.index}: ${d.text}`)
      .join("\n"),
  };
  return DISTRACTOR_JUDGE_USER_TEMPLATE.replace(
    /\{\{(\w+)\}\}/g,
    (match, key: string) => (key in values ? values[key]! : match),
  );
}

export function buildJudgeMessages(input: JudgeInput) {
  return [
    { role: "system" as const, content: DISTRACTOR_JUDGE_SYSTEM_PROMPT },
    { role: "user" as const, content: buildJudgeUserMessage(input) },
  ];
}

export type JudgeVerdict = {
  index: number;
  validIncorrect: boolean;
  languageOk: boolean;
};

export type JudgeParseResult =
  | { valid: true; parsed: { distractors: JudgeVerdict[] }; diagnostics: [] }
  | { valid: false; parsed: unknown; diagnostics: string[] };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Строга перевірка контракту: рівно {"distractors":[...]}, рівно один запис на кожен
 * наданий індекс, без невідомих/повторних індексів і зайвих ключів, булеві поля.
 */
export function parseJudgeOutput(
  content: string | null | undefined,
  expectedIndices: number[],
): JudgeParseResult {
  if (typeof content !== "string" || content.trim().length === 0) {
    return { valid: false, parsed: null, diagnostics: ["empty_content"] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.trim());
  } catch {
    return { valid: false, parsed: null, diagnostics: ["not_json"] };
  }
  const diagnostics: string[] = [];
  if (!isObject(parsed)) {
    return { valid: false, parsed, diagnostics: ["root_not_object"] };
  }
  const extraRootKeys = Object.keys(parsed).filter((k) => k !== "distractors");
  if (extraRootKeys.length > 0) {
    diagnostics.push(`unexpected_root_keys:${extraRootKeys.join(",")}`);
  }
  const entries = parsed.distractors;
  if (!Array.isArray(entries)) {
    return {
      valid: false,
      parsed,
      diagnostics: [...diagnostics, "distractors_not_array"],
    };
  }

  const expected = new Set(expectedIndices);
  const seen = new Set<number>();
  const verdicts: JudgeVerdict[] = [];
  entries.forEach((entry, position) => {
    if (!isObject(entry)) {
      diagnostics.push(`entry_${position}_not_object`);
      return;
    }
    const extraKeys = Object.keys(entry).filter(
      (k) => k !== "index" && k !== "validIncorrect" && k !== "languageOk",
    );
    if (extraKeys.length > 0) {
      diagnostics.push(
        `entry_${position}_unexpected_keys:${extraKeys.join(",")}`,
      );
    }
    const { index, validIncorrect, languageOk } = entry;
    if (typeof index !== "number" || !Number.isInteger(index)) {
      diagnostics.push(`entry_${position}_invalid_index`);
      return;
    }
    if (!expected.has(index)) {
      diagnostics.push(`unknown_index:${index}`);
    } else if (seen.has(index)) {
      diagnostics.push(`duplicate_index:${index}`);
    }
    seen.add(index);
    if (typeof validIncorrect !== "boolean") {
      diagnostics.push(`entry_${position}_validIncorrect_not_boolean`);
    }
    if (typeof languageOk !== "boolean") {
      diagnostics.push(`entry_${position}_languageOk_not_boolean`);
    }
    if (
      typeof validIncorrect === "boolean" &&
      typeof languageOk === "boolean"
    ) {
      verdicts.push({ index, validIncorrect, languageOk });
    }
  });
  for (const index of expectedIndices) {
    if (!seen.has(index)) {
      diagnostics.push(`missing_index:${index}`);
    }
  }

  if (diagnostics.length > 0) {
    return { valid: false, parsed, diagnostics };
  }
  const order = new Map(expectedIndices.map((k, i) => [k, i]));
  verdicts.sort((a, b) => order.get(a.index)! - order.get(b.index)!);
  return { valid: true, parsed: { distractors: verdicts }, diagnostics: [] };
}
