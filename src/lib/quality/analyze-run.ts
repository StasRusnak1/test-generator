/**
 * Чистий аналіз збереженого GenerationRun (без БД і без викликів LLM).
 * Реалізовано S_format, S_relevance, S_diversity і S_distractors; Q(T) — сувора агрегація (D20).
 * Оцінювачі (qwen3-embedding@1, distractor-judge@1) беруться лише з AnalysisConfig (A1).
 */
import { parseJsonFromLlmOutputDetailed } from "@/lib/ai/parse-llm-json";
import { outputContractOf } from "@/lib/ai/prompt-variants";
import type { GenerationRunRecord } from "@/lib/generation-runs/generation-run-record";
import {
  ANALYZER_VERSION,
  analysisConfigHash,
  canonicalJson,
} from "@/lib/quality/config";
import { computeDistractorMetric } from "@/lib/quality/distractors/distractor-metric";
import {
  createDistractorJudgeClient,
  type JudgeClient,
} from "@/lib/quality/distractors/judge-client";
import { evaluateFormatChecks } from "@/lib/quality/format/format-checks";
import { computeSemanticMetrics } from "@/lib/quality/semantic-metrics";
import { createQwen3EmbeddingBackend } from "@/lib/quality/similarity/qwen3-embedding";
import { tfidfBackend } from "@/lib/quality/similarity/tfidf";
import { chunkExcerpt, type Chunk } from "@/lib/quality/text/chunker";
import {
  analyzableQuestions,
  type AnalyzableQuestion,
} from "@/lib/quality/text/question-representation";
import type {
  AggregateResult,
  AnalysisConfig,
  AnalysisInput,
  DistractorDetails,
  FormatDetails,
  JudgeEvidence,
  MetricId,
  MetricResult,
  QualityAnalysisMetrics,
  QualityAnalysisRecord,
} from "@/lib/quality/types";

/** Поля GenerationRun, потрібні аналізатору */
export type AnalyzableRun = Pick<
  GenerationRunRecord,
  "outcome" | "kind" | "request" | "response" | "prompt" | "source"
> & { llm?: Pick<GenerationRunRecord["llm"], "resolvedModel" | "requestedModel"> };

/** Збережені докази судді того самого GenerationRun + configHash (§6.4.6) */
export type StoredJudgeEvidence = {
  byQuestion: ReadonlyMap<number, JudgeEvidence>;
  judgeRuntime?: Record<string, string>;
};

/** Докази судді зі збереженого аналізу (той самий GenerationRun + configHash) */
export function judgeEvidenceFromDetails(
  details: DistractorDetails | undefined,
): StoredJudgeEvidence | undefined {
  if (!details?.perQuestion?.length) {
    return undefined;
  }
  const byQuestion = new Map<number, JudgeEvidence>();
  for (const q of details.perQuestion) {
    if (q.judge) {
      byQuestion.set(q.questionIndex, q.judge);
    }
  }
  return { byQuestion, ...(details.judgeRuntime ? { judgeRuntime: details.judgeRuntime } : {}) };
}

/**
 * §6.4.6: докази судді незмінні для того самого GenerationRun і тієї самої секції config.distractors.
 * Обирається найраніший аналіз із такою секцією та збереженими доказами — незалежно від
 * семантичного бекенду (tfidf@1 / qwen3-embedding@1), який на суддю не впливає.
 */
export function selectStoredJudgeEvidence(
  previous: { config?: { distractors?: unknown }; metrics?: { distractors?: { details?: DistractorDetails } } }[],
  distractorsConfig: AnalysisConfig["distractors"],
): StoredJudgeEvidence | undefined {
  const key = canonicalJson(distractorsConfig);
  for (const analysis of previous) {
    if (analysis.config?.distractors && canonicalJson(analysis.config.distractors) === key) {
      const evidence = judgeEvidenceFromDetails(analysis.metrics?.distractors?.details);
      if (evidence) {
        return evidence;
      }
    }
  }
  return undefined;
}

export type AnalyzeRunOptions = {
  storedJudgeEvidence?: StoredJudgeEvidence;
  /** Для тестів; типово — зафіксований distractor-judge@1 */
  judge?: JudgeClient;
};

export type RunAnalysisResult =
  | { status: "analyzed"; record: QualityAnalysisRecord }
  | { status: "skipped"; reason: "infrastructure_failed" };

const METRIC_ORDER: MetricId[] = ["format", "relevance", "diversity", "distractors"];

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function formatMetric(
  run: AnalyzableRun,
  formatChecks: AnalysisConfig["formatChecks"],
): MetricResult<FormatDetails> {
  const started = Date.now();
  const algorithm = { ...formatChecks };
  // R3: перевірки задані для контракту test-json@1 (baseline@1, basic@1, structured@1, few-shot@1)
  const contract = outputContractOf({ id: run.prompt.variantId, version: run.prompt.variantVersion });
  if (contract !== "test-json@1") {
    return {
      metric: "format",
      status: "not_applicable",
      value: null,
      algorithm,
      reason: `format-checks@${formatChecks.version} defines the test-json@1 output contract; prompt ${run.prompt.variantId}@${run.prompt.variantVersion} has ${contract ?? "an unknown"} contract`,
    };
  }

  const { value, ...details } = evaluateFormatChecks(
    run.response.rawText,
    {
      questionCount: run.request.questionCount,
      questionTypes: run.request.questionTypes,
      difficulty: run.request.difficulty,
    },
    formatChecks.version,
  );
  return {
    metric: "format",
    status: "ok",
    value,
    algorithm,
    details,
    durationMs: Date.now() - started,
  };
}

type RunContent = {
  /** S1: немає придатного JSON-об'єкта (той самий критерій, що й у format-checks@1) */
  failedGeneration: boolean;
  items: unknown[];
  questions: AnalyzableQuestion[];
  /** null — уривка немає (генерація лише за темою) */
  chunks: Chunk[] | null;
};

/** Відновлений об'єкт, питання в межах N позицій (S3, D27) і чанки уривка (§6.6) */
function runContent(run: AnalyzableRun, config: AnalysisConfig): RunContent {
  const parsed = parseJsonFromLlmOutputDetailed(run.response.rawText ?? "");
  const root = parsed.ok && isObject(parsed.value) ? parsed.value : null;
  const items = root && Array.isArray(root.questions) ? root.questions : [];
  return {
    failedGeneration: root === null,
    items,
    questions: analyzableQuestions(items, run.request.questionCount),
    chunks: run.source ? chunkExcerpt(run.source.excerpt.text, config.chunker) : null,
  };
}

function analysisInput(run: AnalyzableRun, content: RunContent): AnalysisInput {
  const N = run.request.questionCount;
  return {
    questionSource: "parsed_raw",
    totalQuestionItems: content.items.length,
    requestedPositions: N,
    excludedExtraItems: Math.max(0, content.items.length - N),
    analyzableQuestionCount: content.questions.length,
    ...(content.chunks ? { chunkCount: content.chunks.length } : {}),
    ...(run.source?.excerpt.sha256 ? { excerptSha256: run.source.excerpt.sha256 } : {}),
  };
}

/** Q(T) зі строгою політикою: без перенормування ваг (D20) */
export function aggregateMetrics(
  metrics: QualityAnalysisMetrics,
  aggregation: AnalysisConfig["aggregation"],
): AggregateResult {
  const missing = METRIC_ORDER.filter((m) => metrics[m].status !== "ok");
  if (missing.length > 0) {
    return { status: "not_applicable", value: null, weights: aggregation.weights, missing };
  }
  const value = METRIC_ORDER.reduce(
    (sum, m) => sum + aggregation.weights[m] * (metrics[m].value ?? 0),
    0,
  );
  return { status: "ok", value, weights: aggregation.weights, missing };
}

export async function analyzeRunRecord(
  run: AnalyzableRun,
  config: AnalysisConfig,
  options: AnalyzeRunOptions = {},
): Promise<RunAnalysisResult> {
  // S2: інфраструктурні збої не є помилками формату моделі й не отримують метрик
  if (run.outcome === "infrastructure_failed" || run.response.status !== "ok") {
    return { status: "skipped", reason: "infrastructure_failed" };
  }

  const content = runContent(run, config);
  // Бекенд обирається конфігурацією: tfidf@1 (базовий, типовий) або qwen3-embedding@1.
  // Помилки бекенду ембедингів не перехоплюються — аналіз завершується явною помилкою.
  const semantic =
    config.similarity.backend === "embedding"
      ? await computeSemanticMetrics(content, createQwen3EmbeddingBackend(config.similarity), config)
      : await computeSemanticMetrics(content, tfidfBackend, config);
  const metrics: QualityAnalysisMetrics = {
    format: formatMetric(run, config.formatChecks),
    relevance: semantic.relevance,
    diversity: semantic.diversity,
    // §6.4: завжди qwen3-embedding@1 і distractor-judge@1 з AnalysisConfig, незалежно від similarity (A1)
    distractors: await computeDistractorMetric(
      {
        failedGeneration: content.failedGeneration,
        items: content.items,
        requestedCount: run.request.questionCount,
        chunks: content.chunks,
        generatorModel: run.llm?.resolvedModel ?? run.llm?.requestedModel ?? null,
      },
      config.distractors,
      {
        embedding: createQwen3EmbeddingBackend(config.distractors.embedding),
        judge: options.judge ?? createDistractorJudgeClient(config.distractors.judge),
        storedEvidence: options.storedJudgeEvidence?.byQuestion ?? new Map(),
        storedJudgeRuntime: options.storedJudgeEvidence?.judgeRuntime,
      },
    ),
  };
  const appCommit = process.env.APP_COMMIT?.trim();

  return {
    status: "analyzed",
    record: {
      analyzerVersion: ANALYZER_VERSION,
      ...(appCommit ? { appCommit } : {}),
      config,
      configHash: analysisConfigHash(config),
      input: analysisInput(run, content),
      metrics,
      aggregate: aggregateMetrics(metrics, config.aggregation),
    },
  };
}
