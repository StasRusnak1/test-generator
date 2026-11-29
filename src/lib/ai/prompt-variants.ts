import type { LlmMessage } from "@/lib/ai/llm-completion";
import {
  buildRegenerateQuestionsUserMessage,
  REGENERATE_SYSTEM_PROMPT,
} from "@/lib/ai/regenerate-questions-messages";
import {
  buildTestGenerationUserMessage,
  resolvePromptLimits,
  selectPromptExcerpt,
  TEST_GENERATION_SYSTEM_PROMPT,
  type PromptExcerpt,
  type PromptLimits,
} from "@/lib/ai/test-generation-messages";
import { sha256 } from "@/lib/utils/hash";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";

export type PromptVariantRef = { id: string; version: number };

/**
 * Контракт виводу: формат JSON, який просить промпт. format-checks@1/@2 оцінюють лише
 * контракт test-json@1 (§5.1, R3); усі варіанти генерації повного тесту мають саме його.
 */
export type OutputContract = "test-json@1" | "questions-json@1";

/** Поточні промпти застосунку без змін тексту. */
export const GENERATION_PROMPT_BASELINE: PromptVariantRef = {
  id: "baseline",
  version: 1,
};
export const REGENERATE_PROMPT_BASELINE: PromptVariantRef = {
  id: "regenerate-baseline",
  version: 1,
};

export type BuiltPrompt = {
  variant: PromptVariantRef;
  outputContract: OutputContract;
  limits: PromptLimits;
  systemPrompt: string;
  userPrompt: string;
  messages: LlmMessage[];
  /** Уривок документа, що потрапив у userPrompt (null — без документа) */
  excerpt: PromptExcerpt | null;
};

export type RegeneratePromptInput = Parameters<
  typeof buildRegenerateQuestionsUserMessage
>[0];

type GenerationVariant = {
  ref: PromptVariantRef;
  outputContract: "test-json@1";
  buildUser(params: GenerateTestRequest, limits: PromptLimits): string;
};

function descriptionForPrompt(description: string | undefined, cap: number): string {
  const raw = description?.trim() ?? "";
  return raw.length > cap ? `${raw.slice(0, cap)}\n[…обрізано через ліміт промпту]` : raw;
}

/** Мінімальний опис структури JSON — спільний для basic@1 (той самий контракт test-json@1) */
function contractSkeleton(params: GenerateTestRequest): string {
  return `{
  "title": "назва тесту",
  "topic": "тема",
  "description": "короткий опис тесту",
  "difficulty": "${params.difficulty}",
  "questionTypes": [використані типи питань],
  "questionCount": ${params.questionCount},
  "questions": [
    {
      "id": "q1",
      "type": "тип питання",
      "text": "текст питання",
      "options": ["варіант 1", "варіант 2", "варіант 3"],
      "correctAnswers": ["правильний варіант"],
      "explanation": "пояснення"
    }
  ]
}`;
}

/** basic@1 — проста інструкція генерації з мінімальним описом структури JSON */
function buildBasicUser(params: GenerateTestRequest, limits: PromptLimits): string {
  const excerpt = selectPromptExcerpt(params.documentText, limits.excerptMaxChars);
  const description = descriptionForPrompt(params.description, limits.descriptionMaxChars);
  const lines = [
    `Створи тест українською мовою на тему «${params.topic}».`,
    `Складність: ${params.difficulty}. Кількість питань: ${params.questionCount}. Типи питань: ${params.questionTypes.join(", ")}.`,
    ...(description ? [`Додаткові вимоги: ${description}`] : []),
    ...(excerpt ? ["", "Матеріал для тесту:", "---", excerpt.text, "---"] : []),
    "",
    "Поверни лише один JSON-об'єкт такої структури:",
    contractSkeleton(params),
  ];
  return lines.join("\n");
}

/** Приклад для few-shot@1: інша тема й кількість; відповідає контракту test-json@1 */
export const FEW_SHOT_EXAMPLE = {
  title: "Фотосинтез",
  topic: "Фотосинтез",
  description: "Базові поняття про фотосинтез у рослин.",
  difficulty: "easy",
  questionTypes: ["single_choice"],
  questionCount: 2,
  questions: [
    {
      id: "q1",
      type: "single_choice",
      text: "У якій частині клітини відбувається фотосинтез?",
      options: ["У хлоропластах", "У мітохондріях", "У ядрі", "У рибосомах"],
      correctAnswers: ["У хлоропластах"],
      explanation: "Фотосинтез відбувається в хлоропластах, що містять хлорофіл.",
    },
    {
      id: "q2",
      type: "single_choice",
      text: "Який газ рослини поглинають під час фотосинтезу?",
      options: ["Вуглекислий газ", "Кисень", "Азот"],
      correctAnswers: ["Вуглекислий газ"],
      explanation: "Під час фотосинтезу рослини поглинають вуглекислий газ і виділяють кисень.",
    },
  ],
};

/** few-shot@1 — structured@1 плюс приклад правильної відповіді */
function buildFewShotUser(params: GenerateTestRequest, limits: PromptLimits): string {
  return `${buildStructuredUser(params, limits)}

Приклад правильно оформленої відповіді для іншої теми й іншої кількості питань (лише як зразок формату; не копіюй його зміст і дотримуйся параметрів, указаних вище):
${JSON.stringify(FEW_SHOT_EXAMPLE, null, 2)}`;
}

/** structured@1 — детальні правила та структура JSON; текст ідентичний baseline@1 */
function buildStructuredUser(params: GenerateTestRequest, limits: PromptLimits): string {
  return buildTestGenerationUserMessage(params, {
    documentExcerptMaxChars: limits.excerptMaxChars,
    descriptionMaxChars: limits.descriptionMaxChars,
  });
}

const GENERATION_VARIANTS: Record<string, GenerationVariant> = {
  "baseline@1": { ref: GENERATION_PROMPT_BASELINE, outputContract: "test-json@1", buildUser: buildStructuredUser },
  "basic@1": { ref: { id: "basic", version: 1 }, outputContract: "test-json@1", buildUser: buildBasicUser },
  "structured@1": { ref: { id: "structured", version: 1 }, outputContract: "test-json@1", buildUser: buildStructuredUser },
  "few-shot@1": { ref: { id: "few-shot", version: 1 }, outputContract: "test-json@1", buildUser: buildFewShotUser },
};

/** Варіанти промптів для експериментів розділу 3 */
export const EXPERIMENT_PROMPT_VARIANTS = ["basic@1", "structured@1", "few-shot@1"] as const;
export type ExperimentPromptVariant = (typeof EXPERIMENT_PROMPT_VARIANTS)[number];

export function variantKey(ref: PromptVariantRef): string {
  return `${ref.id}@${ref.version}`;
}

/** Контракт виводу збереженого варіанта; null — невідомий варіант */
export function outputContractOf(ref: PromptVariantRef): OutputContract | null {
  const key = variantKey(ref);
  if (key === variantKey(REGENERATE_PROMPT_BASELINE)) {
    return "questions-json@1";
  }
  return GENERATION_VARIANTS[key]?.outputContract ?? null;
}

function built(
  variant: PromptVariantRef,
  outputContract: OutputContract,
  limits: PromptLimits,
  systemPrompt: string,
  userPrompt: string,
  documentText: string | undefined,
): BuiltPrompt {
  return {
    variant,
    outputContract,
    limits,
    systemPrompt,
    userPrompt,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    excerpt: selectPromptExcerpt(documentText, limits.excerptMaxChars),
  };
}

/**
 * Промпт генерації повного тесту. Без опцій — baseline@1 з лімітами провайдера (поведінка застосунку).
 * Експеримент задає варіант і фіксовані ліміти, однакові для всіх генераторів.
 */
export function buildGenerationPrompt(
  params: GenerateTestRequest,
  options: { variant?: string; limits?: PromptLimits } = {},
): BuiltPrompt {
  const key = options.variant ?? variantKey(GENERATION_PROMPT_BASELINE);
  const variant = GENERATION_VARIANTS[key];
  if (!variant) {
    throw new Error(`Unknown prompt variant ${key}`);
  }
  const limits = options.limits ?? resolvePromptLimits();
  return built(
    variant.ref,
    variant.outputContract,
    limits,
    TEST_GENERATION_SYSTEM_PROMPT,
    variant.buildUser(params, limits),
    params.documentText,
  );
}

export function buildRegeneratePrompt(input: RegeneratePromptInput): BuiltPrompt {
  return built(
    REGENERATE_PROMPT_BASELINE,
    "questions-json@1",
    resolvePromptLimits(),
    REGENERATE_SYSTEM_PROMPT,
    buildRegenerateQuestionsUserMessage(input),
    input.documentText,
  );
}

const PROBE_PARAMS: GenerateTestRequest = {
  topic: "{{topic}}",
  description: "{{description}}",
  difficulty: "medium",
  questionCount: 5,
  questionTypes: ["single_choice"],
  documentText: "{{documentText}}",
};

/**
 * SHA-256 тексту варіанта: системний промпт і користувацьке повідомлення, відрендерені
 * з фіксованими плейсхолдерами — не залежить від форматування коду чи збірки.
 */
export function promptVariantSha256(key: string): string {
  const prompt = buildGenerationPrompt(PROBE_PARAMS, {
    variant: key,
    limits: { excerptMaxChars: 45_000, descriptionMaxChars: 6000 },
  });
  return sha256(JSON.stringify({ system: prompt.systemPrompt, user: prompt.userPrompt }));
}
