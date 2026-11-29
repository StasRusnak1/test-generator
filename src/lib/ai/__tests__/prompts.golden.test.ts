/**
 * Golden-тести промптів: текст повідомлень має лишатися байт-у-байт однаковим
 * після рефакторингу (виділення selectPromptExcerpt, реєстр варіантів промптів).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildTestGenerationUserMessage,
  computeDocumentPromptMeta,
  TEST_GENERATION_SYSTEM_PROMPT,
} from "@/lib/ai/test-generation-messages";
import {
  buildRegenerateQuestionsUserMessage,
  REGENERATE_SYSTEM_PROMPT,
} from "@/lib/ai/regenerate-questions-messages";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import type { Question } from "@/types/test";

const LONG_DOC = Array.from(
  { length: 1300 },
  (_, i) => `Речення номер ${i + 1} про історію козацтва.`,
).join(" ");

const BASE: GenerateTestRequest = {
  topic: "Козацька доба",
  description: "Акцент на Хмельниччині",
  difficulty: "medium",
  questionCount: 5,
  questionTypes: ["single_choice"],
};

const GENERATION_CASES: { id: string; params: GenerateTestRequest }[] = [
  { id: "topic-only", params: BASE },
  { id: "empty-description", params: { ...BASE, description: "" } },
  { id: "long-description", params: { ...BASE, description: "Д".repeat(6000) } },
  { id: "short-document", params: { ...BASE, documentText: "  Короткий текст документа.  " } },
  { id: "long-document", params: { ...BASE, documentText: LONG_DOC } },
  {
    id: "mixed-types",
    params: { ...BASE, questionTypes: ["single_choice", "true_false"], questionCount: 3 },
  },
];

const QUESTIONS: Question[] = [
  { id: "q1", type: "single_choice", text: "Питання 1?", options: ["A", "B", "C"], correctAnswers: ["A"], explanation: "e1" },
  { id: "q2", type: "single_choice", text: "П".repeat(600), options: ["A", "B", "C"], correctAnswers: ["B"], explanation: "Е".repeat(300) },
];

afterEach(() => {
  vi.unstubAllEnvs();
});

it("regenerate system prompt equals the former inline literal", () => {
  // Дослівна копія константи REGENERATE_SYSTEM з fetch-regenerated-questions-json.ts до рефакторингу.
  const former = `${TEST_GENERATION_SYSTEM_PROMPT}

Зараз ти повертаєш лише один JSON-об'єкт виду {"questions":[...]} без інших ключів на верхньому рівні.`;
  expect(REGENERATE_SYSTEM_PROMPT).toBe(former);
});

describe.each(["openai"])("golden prompts (%s)", (provider) => {
  it("system prompt", () => {
    expect(TEST_GENERATION_SYSTEM_PROMPT).toMatchSnapshot();
  });

  it.each(GENERATION_CASES)("generation user message: $id", ({ params }) => {
    vi.stubEnv("AI_PROVIDER", provider);
    expect(buildTestGenerationUserMessage(params)).toMatchSnapshot();
    expect(computeDocumentPromptMeta(params)).toMatchSnapshot();
  });

  it.each([
    { id: "no-document", documentText: undefined },
    { id: "long-document", documentText: LONG_DOC },
  ])("regenerate user message: $id", ({ documentText }) => {
    vi.stubEnv("AI_PROVIDER", provider);
    expect(
      buildRegenerateQuestionsUserMessage({
        topic: "Козацька доба",
        description: "",
        difficulty: "hard",
        questionTypes: ["single_choice"],
        sortedIndices0: [1],
        allQuestions: QUESTIONS,
        documentText,
      }),
    ).toMatchSnapshot();
  });
});
