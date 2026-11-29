/** Типи модуля аналізу якості (docs/quality-analysis.md §7.2, §8). */
import type {
  EmbeddingBackendConfig,
  SimilarityBackendConfig,
  SimilarityRuntimeMetadata,
} from "@/lib/quality/similarity/similarity";
import type { ChunkerConfig } from "@/lib/quality/text/chunker";

export type MetricId = "format" | "relevance" | "diversity" | "distractors";

export type MetricStatus = "ok" | "not_applicable" | "not_implemented" | "error";

export type MetricResult<D = unknown> = {
  metric: MetricId;
  status: MetricStatus;
  /** У [0,1] тоді й лише тоді, коли status = "ok" */
  value: number | null;
  algorithm: { id: string; version: number };
  reason?: string;
  details?: D;
  durationMs?: number;
};

export type FormatCheckId =
  | "F01" | "F02" | "F03" | "F04" | "F05" | "F06" | "F07"
  | "F08" | "F09" | "F10" | "F11" | "F12" | "F13" | "F14"
  | "F15" | "F16" | "F17" | "F18" | "F19" | "F20" | "F21"
  /** Лише format-checks@2 */
  | "F22";

export type FormatCheckResult = {
  id: FormatCheckId;
  name: string;
  applicable: boolean;
  /** null — не оцінювалася (не застосовна або генерація неуспішна) */
  passed: boolean | null;
  /** Позиції в масиві questions, що не пройшли перевірку (для перевірок над питаннями) */
  failingItems?: number[];
  note?: string;
};

export type FormatDetails = {
  /** S1: немає придатного JSON-об'єкта → S_format = 0 */
  failedGeneration: boolean;
  checks: FormatCheckResult[];
  /** Кількість оцінених перевірок, що пройшли */
  passed: number;
  /** |A| — кількість застосовних перевірок за запитаним контрактом (D26) */
  applicable: number;
};

export type MetricWeights = Record<MetricId, number>;

export type FormatChecksVersion = 1 | 2;

/**
 * Конфігурація аналізатора (§7.2). Секції ще не реалізованих метрик додаються
 * у відповідних фазах (§5.1, R4); кожна секція впливає на configHash.
 */
export type AnalysisConfig = {
  /** @1 — відтворення ранніх аналізів; @2 (= @1 + F22) — типова конфігурація */
  formatChecks: { id: "format-checks"; version: FormatChecksVersion };
  representation: { id: "question_text"; version: 1 };
  chunker: ChunkerConfig;
  similarity: SimilarityBackendConfig;
  similarityMapping: "clamp01@1";
  diversity: { topPairs: number };
  distractors: DistractorsConfig;
  aggregation: { weights: MetricWeights; missingPolicy: "strict" };
};

/** distractor-judge@1 (§6.4.4) */
export type DistractorJudgeConfig = {
  id: "distractor-judge@1";
  runtime: "ollama";
  endpoint: "/api/chat";
  model: "qwen3:4b-instruct";
  modelDigest: "0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0";
  temperature: 0;
  seed: 0;
  think: false;
  stream: false;
  format: "json";
  promptVersion: "distractor-judge@1";
  /** SHA-256 зафіксованого шаблону промпту — зміна промпту змінює configHash */
  promptSha256: string;
};

/** distractor-quality@1 (§6.4) */
export type DistractorsConfig = {
  id: "distractor-quality";
  version: 1;
  scope: "single_choice";
  componentWeights: { plausibility: number; incorrectness: number; distinctness: number; language: number };
  plausibilityWeights: { question: number; sourceChunk: number };
  /** Зафіксований бекенд, незалежний від `similarity` */
  embedding: EmbeddingBackendConfig;
  judge: DistractorJudgeConfig;
};

export type SimilarityPair = { raw: number; sim01: number };

export type DistractorNotAnalyzableReason =
  | "not_single_choice"
  | "no_question_text"
  | "invalid_correct_answer"
  | "fewer_than_two_distractors"
  | "no_source_chunks"
  | "no_best_source_chunk";

export type JudgeEvidence = {
  /** SHA-256 повідомлень запиту — для перевірки незмінності при повторному використанні */
  requestSha256: string;
  /** Дослівний message.content */
  rawResponse: string | null;
  parsed: unknown;
  valid: boolean;
  diagnostics: string[];
  doneReason?: string;
  usage?: { promptTokens?: number; completionTokens?: number };
  latencyMs?: number;
  /** true — узято зі збереженого аналізу з тим самим configHash, суддю не викликано */
  reused: boolean;
};

export type DistractorQuestionResult = {
  questionIndex: number;
  status: "analyzed" | "judge_invalid_output";
  correctOptionIndex: number;
  distractorOptionIndices: number[];
  bestChunk: { index: number } & SimilarityPair;
  distractors: {
    index: number;
    simQuestion: SimilarityPair;
    simChunk: SimilarityPair;
    plausibility: number;
    validIncorrect: boolean | null;
    languageOk: boolean | null;
  }[];
  pairs: ({ i: number; j: number } & SimilarityPair)[];
  judge: JudgeEvidence;
  /** null, якщо вихід судді непридатний */
  components: { plausibility: number; incorrectness: number; distinctness: number; language: number } | null;
  score: number | null;
};

export type DistractorDetails = {
  eligibleQuestionCount: number;
  analyzedQuestionCount: number;
  notAnalyzable: { questionIndex: number; reason: DistractorNotAnalyzableReason }[];
  judgeInvalidQuestions: number[];
  judgeMatchesGeneratorModel: boolean;
  generatorModel: string | null;
  embedding: EmbeddingBackendConfig;
  embeddingRuntime?: SimilarityRuntimeMetadata;
  judge: DistractorJudgeConfig;
  judgeRuntime?: Record<string, string>;
  perQuestion: DistractorQuestionResult[];
};

export type RelevanceDetails = {
  similarity: SimilarityBackendConfig;
  /** Дані середовища бекенду (напр., digest моделі Ollama); не входять у configHash */
  runtime?: SimilarityRuntimeMetadata;
  chunks: { index: number; start: number; end: number; chars: number }[];
  perQuestion: {
    /** Позиція в масиві questions сирого JSON */
    questionIndex: number;
    /** null — подібність до всіх чанків дорівнює 0 (напр., нульовий вектор) */
    bestChunkIndex: number | null;
    rawSimilarity: number;
    similarity01: number;
  }[];
  zeroVectorQuestions: number[];
};

export type DiversityDetails = {
  similarity: SimilarityBackendConfig;
  runtime?: SimilarityRuntimeMetadata;
  pairCount: number;
  meanRawSimilarity: number;
  meanSimilarity01: number;
  /** Найподібніші пари (i, j — позиції в questions), за спаданням сирої подібності */
  topPairs: { i: number; j: number; rawSimilarity: number; similarity01: number }[];
  zeroVectorQuestions: number[];
};

export type AnalysisInput = {
  questionSource: "parsed_raw";
  totalQuestionItems: number;
  requestedPositions: number;
  excludedExtraItems: number;
  analyzableQuestionCount: number;
  chunkCount?: number;
  excerptSha256?: string;
};

export type AggregateResult = {
  status: "ok" | "not_applicable";
  value: number | null;
  weights: MetricWeights;
  missing: MetricId[];
};

export type QualityAnalysisMetrics = {
  format: MetricResult<FormatDetails>;
  relevance: MetricResult<RelevanceDetails>;
  diversity: MetricResult<DiversityDetails>;
  distractors: MetricResult<DistractorDetails>;
};

/** Документ QualityAnalysis без _id/generationRunId/часових міток */
export type QualityAnalysisRecord = {
  analyzerVersion: string;
  appCommit?: string;
  config: AnalysisConfig;
  configHash: string;
  input: AnalysisInput;
  metrics: QualityAnalysisMetrics;
  aggregate: AggregateResult;
};
