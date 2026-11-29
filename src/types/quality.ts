/**
 * DTO для UI аналізу якості: запуски генерації, їхні аналізи та зведення експериментів.
 * Лише типи — безпечно імпортувати в клієнтських компонентах.
 */
import type { GenerationOutcome } from "@/lib/generation-runs/generation-run-record";
import type {
  AggregateResult,
  AnalysisInput,
  MetricId,
  MetricStatus,
  QualityAnalysisMetrics,
} from "@/lib/quality/types";

export type { GenerationOutcome };

export const ANALYSIS_BACKEND_IDS = ["qwen3-embedding@1", "tfidf@1"] as const;
export type AnalysisBackendId = (typeof ANALYSIS_BACKEND_IDS)[number];

export type AnalysisSummary = {
  analysisId: string;
  backend: AnalysisBackendId | null;
  createdAt: string;
  aggregate: AggregateResult;
  metrics: Record<MetricId, { status: MetricStatus; value: number | null }>;
};

export type GenerationRunListItem = {
  _id: string;
  createdAt: string;
  origin: "app" | "experiment";
  kind: "full" | "regenerate";
  outcome: GenerationOutcome;
  provider: string;
  model: string;
  promptVariant: string | null;
  topic: string;
  sourceLabel: string | null;
  mode: "document" | "topic";
  questionCount: number;
  experiment: {
    id: string;
    generatorId: string;
    sourceId: string;
    repeatIndex: number;
    attempt: number;
  } | null;
  savedTestId: string | null;
  analyses: AnalysisSummary[];
};

export type QualityAnalysisView = {
  analysisId: string;
  backend: AnalysisBackendId | null;
  createdAt: string;
  configHash: string;
  analyzerVersion: string;
  input: AnalysisInput;
  metrics: QualityAnalysisMetrics;
  aggregate: AggregateResult;
};

export type GenerationRunDetail = Omit<GenerationRunListItem, "analyses"> & {
  request: {
    mode: "document" | "topic";
    topic: string;
    description: string;
    difficulty: string;
    questionCount: number;
    questionTypes: string[];
  };
  llm: {
    provider: string;
    requestedModel: string;
    resolvedModel: string | null;
    pinned: boolean;
    modelDigest: string | null;
    params: Record<string, unknown>;
  };
  prompt: { variantId: string; variantVersion: number; variantSha256: string | null };
  response: {
    status: string;
    httpStatus: number | null;
    finishReason: string | null;
    latencyMs: number | null;
    promptTokens: number | null;
    completionTokens: number | null;
    errorMessage: string | null;
    rawText: string | null;
  };
  parse: { status: string; repairs: string[]; errorMessage: string | null };
  normalization: { status: string; errorMessage: string | null; transformationCount: number };
  source: {
    filename: string | null;
    excerptText: string;
    excerptChars: number;
    totalChars: number;
    truncated: boolean;
  } | null;
  /** parsedJson.questions до нормалізації (індекси метрик посилаються саме на нього) */
  rawQuestions: unknown[];
  analyses: QualityAnalysisView[];
};

export type MetricAverage = { mean: number | null; n: number };

export type MetricAverages = Record<MetricId | "aggregate", MetricAverage>;

export type ExperimentGroupSummary = { key: string; runs: number; averages: MetricAverages };

export type ExperimentBackendSummary = {
  backend: AnalysisBackendId;
  analyzedRuns: number;
  overall: MetricAverages;
  byGenerator: ExperimentGroupSummary[];
  byPromptVariant: ExperimentGroupSummary[];
  bySource: ExperimentGroupSummary[];
};

export type ExperimentListItem = {
  experimentId: string;
  description: string;
  createdAt: string;
  planned: number;
  completed: number;
};

export type ExperimentSummary = ExperimentListItem & {
  configSha256: string;
  appCommit: string | null;
  repeats: number;
  seeds: (number | null)[];
  questionCount: number;
  questionTypes: string[];
  generators: { id: string; provider: string; model: string; modelDigest: string | null }[];
  promptVariants: string[];
  sources: { id: string; topic: string }[];
  outcomes: Record<Exclude<GenerationOutcome, "infrastructure_failed">, number>;
  /** Слоти (умова × повтор), для яких поки немає жодного запуску без інфраструктурного збою */
  missingSlots: number;
  infrastructureFailedAttempts: number;
  retriedSlots: number;
  selfEvaluationRuns: number;
  backends: ExperimentBackendSummary[];
};
