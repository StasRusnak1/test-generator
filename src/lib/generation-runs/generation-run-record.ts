/**
 * Форма запису GenerationRun (docs/quality-analysis.md §7.1) без userId/_id.
 * Окремий модуль без залежності від mongoose, щоб конвеєр генерації можна було тестувати без БД.
 */
import type { LlmProvider, LlmUsage } from "@/lib/ai/llm-completion";
import type {
  NormalizationTransformation,
} from "@/lib/ai/normalize-ai-test-detailed";
import type { ParseRecovery, ParseRepair } from "@/lib/ai/parse-llm-json";
import type { CreateTestPayload, Difficulty, Question, QuestionType } from "@/types/test";

export const GENERATION_PIPELINE_VERSION = "generation-run@1";

export type GenerationOutcome =
  | "succeeded"
  | "normalization_failed"
  | "generation_failed"
  | "infrastructure_failed";

/** Прив'язка запуску до експерименту (розділ 3); умова = генератор × варіант промпту × джерело */
export type ExperimentRunInfo = {
  id: string;
  /** SHA-256 канонічної конфігурації експерименту */
  configSha256: string;
  conditionId: string;
  generatorId: string;
  promptVariant: string;
  sourceId: string;
  repeatIndex: number;
  /** Номер спроби для цього repeatIndex (повтори лише після інфраструктурних збоїв) */
  attempt: number;
  labels?: string[];
};

export type GenerationRunRecord = {
  pipelineVersion: string;
  appCommit?: string;
  origin: "app" | "experiment";
  kind: "full" | "regenerate";
  parentRunId?: string;
  experiment?: ExperimentRunInfo;

  request: {
    mode: "document" | "topic";
    topic: string;
    description: string;
    difficulty: Difficulty;
    questionCount: number;
    questionTypes: QuestionType[];
    regenerate?: { questionIndices: number[] };
  };

  source?: {
    filename?: string;
    extension: "pdf" | "docx" | "txt" | null;
    extractor?: { id: string; version: string };
    /** Лише довжина й хеш documentText.trim(); повний текст не зберігається */
    normalizedText: { chars: number; sha256: string };
    excerpt: {
      text: string;
      start: 0;
      end: number;
      chars: number;
      sha256: string;
      truncated: boolean;
    };
  };

  llm: {
    provider: LlmProvider;
    baseUrl: string;
    requestedModel: string;
    resolvedModel?: string;
    /** Для запусків застосунку завжди false; true задає лише експериментальний раннер */
    pinned: boolean;
    /** Ollama: digest моделі-генератора, перевірений раннером перед експериментом */
    modelDigest?: string;
    params: {
      temperature: number;
      maxTokens?: number;
      responseFormat: "json_object" | "json" | null;
      think?: boolean;
      numCtx?: number;
      seed?: number;
    };
  };

  prompt: {
    variantId: string;
    variantVersion: number;
    /** Контракт виводу (§5.1, R3) */
    outputContract?: "test-json@1" | "questions-json@1";
    /** SHA-256 тексту варіанта (promptVariantSha256) */
    variantSha256?: string;
    excerptMaxChars: number;
    descriptionMaxChars: number;
    systemPrompt: string;
    userPrompt: string;
    messagesSha256: string;
  };

  response: {
    status: "ok" | "http_error" | "network_error" | "config_error";
    httpStatus?: number;
    rawText?: string;
    finishReason?: string;
    usage?: LlmUsage;
    providerResponseId?: string;
    latencyMs?: number;
    providerDurationMs?: number;
    errorMessage?: string;
  };

  parse: {
    /** non_object — валідний JSON, але не об'єкт (масив, рядок…): S1, генерація неуспішна */
    status: "strict" | "recovered" | "non_object" | "failed" | "skipped";
    recovery: ParseRecovery | null;
    repairs: ParseRepair[];
    parsedJson?: unknown;
    parsedJsonString?: string;
    errorMessage?: string;
  };

  normalization: {
    status: "ok" | "failed" | "skipped";
    transformations: NormalizationTransformation[];
    payload?: CreateTestPayload | { questions: Question[] };
    errorMessage?: string;
  };

  outcome: GenerationOutcome;
};
