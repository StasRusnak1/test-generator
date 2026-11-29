/**
 * Перетворення збережених GenerationRun / QualityAnalysis (lean-документи) у DTO для UI.
 * Чисті функції без звернень до БД.
 */
import type { MetricId } from "@/lib/quality/types";
import type {
  AnalysisBackendId,
  AnalysisSummary,
  GenerationRunDetail,
  GenerationRunListItem,
  QualityAnalysisView,
} from "@/types/quality";

/* eslint-disable @typescript-eslint/no-explicit-any -- документи Mongo з Mixed-полями */
export type StoredRunDoc = Record<string, any> & { _id: unknown };
export type StoredAnalysisDoc = Record<string, any> & { _id: unknown; generationRunId: unknown };
/* eslint-enable @typescript-eslint/no-explicit-any */

const METRIC_IDS: MetricId[] = ["format", "relevance", "diversity", "distractors"];

const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value ?? ""));

/** Семантичний бекенд аналізу визначається секцією config.similarity */
export function analysisBackendOf(config: unknown): AnalysisBackendId | null {
  const similarity = (config as { similarity?: { backend?: string; id?: string; version?: number } } | null)
    ?.similarity;
  if (similarity?.backend === "tfidf" && similarity.version === 1) {
    return "tfidf@1";
  }
  if (similarity?.backend === "embedding" && similarity.id === "qwen3-embedding@1") {
    return "qwen3-embedding@1";
  }
  return null;
}

export function toAnalysisSummary(doc: StoredAnalysisDoc): AnalysisSummary {
  const metrics = Object.fromEntries(
    METRIC_IDS.map((m) => [
      m,
      { status: doc.metrics?.[m]?.status ?? "error", value: doc.metrics?.[m]?.value ?? null },
    ]),
  ) as AnalysisSummary["metrics"];
  return {
    analysisId: String(doc._id),
    backend: analysisBackendOf(doc.config),
    createdAt: iso(doc.updatedAt ?? doc.createdAt),
    aggregate: doc.aggregate,
    metrics,
  };
}

export function toAnalysisView(doc: StoredAnalysisDoc): QualityAnalysisView {
  return {
    analysisId: String(doc._id),
    backend: analysisBackendOf(doc.config),
    createdAt: iso(doc.updatedAt ?? doc.createdAt),
    configHash: doc.configHash,
    analyzerVersion: doc.analyzerVersion,
    input: doc.input,
    metrics: doc.metrics,
    aggregate: doc.aggregate,
  };
}

/** Останній аналіз кожного бекенду (повторний аналіз з іншим configHash заміщує старіший у UI) */
function latestPerBackend<T extends { backend: AnalysisBackendId | null; createdAt: string }>(items: T[]): T[] {
  const byBackend = new Map<string, T>();
  for (const item of items) {
    const key = item.backend ?? "other";
    const prev = byBackend.get(key);
    if (!prev || prev.createdAt < item.createdAt) {
      byBackend.set(key, item);
    }
  }
  return [...byBackend.values()];
}

function parsedJsonOf(run: StoredRunDoc): unknown {
  if (run.parse?.parsedJson !== undefined) {
    return run.parse.parsedJson;
  }
  if (typeof run.parse?.parsedJsonString === "string") {
    try {
      return JSON.parse(run.parse.parsedJsonString);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function baseItem(run: StoredRunDoc): Omit<GenerationRunListItem, "analyses"> {
  const e = run.experiment;
  return {
    _id: String(run._id),
    createdAt: iso(run.createdAt),
    origin: run.origin,
    kind: run.kind,
    outcome: run.outcome,
    provider: run.llm?.provider ?? "",
    model: run.llm?.resolvedModel ?? run.llm?.requestedModel ?? "",
    promptVariant: e?.promptVariant ?? (run.prompt ? `${run.prompt.variantId}@${run.prompt.variantVersion}` : null),
    topic: run.request?.topic ?? "",
    sourceLabel: run.source?.filename ?? e?.sourceId ?? null,
    mode: run.request?.mode ?? "topic",
    questionCount: run.request?.questionCount ?? 0,
    experiment: e?.id
      ? {
          id: e.id,
          generatorId: e.generatorId,
          sourceId: e.sourceId,
          repeatIndex: e.repeatIndex,
          attempt: e.attempt,
        }
      : null,
    savedTestId: run.savedTestId ? String(run.savedTestId) : null,
  };
}

export function toRunListItem(run: StoredRunDoc, analyses: StoredAnalysisDoc[]): GenerationRunListItem {
  return { ...baseItem(run), analyses: latestPerBackend(analyses.map(toAnalysisSummary)) };
}

export function toRunDetail(run: StoredRunDoc, analyses: StoredAnalysisDoc[]): GenerationRunDetail {
  const parsed = parsedJsonOf(run) as { questions?: unknown } | undefined;
  const excerpt = run.source?.excerpt;
  return {
    ...baseItem(run),
    request: {
      mode: run.request?.mode ?? "topic",
      topic: run.request?.topic ?? "",
      description: run.request?.description ?? "",
      difficulty: run.request?.difficulty ?? "",
      questionCount: run.request?.questionCount ?? 0,
      questionTypes: run.request?.questionTypes ?? [],
    },
    llm: {
      provider: run.llm?.provider ?? "",
      requestedModel: run.llm?.requestedModel ?? "",
      resolvedModel: run.llm?.resolvedModel ?? null,
      pinned: Boolean(run.llm?.pinned),
      modelDigest: run.llm?.modelDigest ?? null,
      params: run.llm?.params ?? {},
    },
    prompt: {
      variantId: run.prompt?.variantId ?? "",
      variantVersion: run.prompt?.variantVersion ?? 0,
      variantSha256: run.prompt?.variantSha256 ?? null,
    },
    response: {
      status: run.response?.status ?? "",
      httpStatus: run.response?.httpStatus ?? null,
      finishReason: run.response?.finishReason ?? null,
      latencyMs: run.response?.latencyMs ?? null,
      promptTokens: run.response?.usage?.promptTokens ?? null,
      completionTokens: run.response?.usage?.completionTokens ?? null,
      errorMessage: run.response?.errorMessage ?? null,
      rawText: run.response?.rawText ?? null,
    },
    parse: {
      status: run.parse?.status ?? "",
      repairs: Array.isArray(run.parse?.repairs)
        ? run.parse.repairs.map((r: { kind?: string }) => String(r?.kind ?? r))
        : [],
      errorMessage: run.parse?.errorMessage ?? null,
    },
    normalization: {
      status: run.normalization?.status ?? "",
      errorMessage: run.normalization?.errorMessage ?? null,
      transformationCount: Array.isArray(run.normalization?.transformations)
        ? run.normalization.transformations.length
        : 0,
    },
    source: excerpt
      ? {
          filename: run.source?.filename ?? null,
          excerptText: excerpt.text ?? "",
          excerptChars: excerpt.chars ?? 0,
          totalChars: run.source?.normalizedText?.chars ?? excerpt.chars ?? 0,
          truncated: Boolean(excerpt.truncated),
        }
      : null,
    rawQuestions: Array.isArray(parsed?.questions) ? parsed.questions : [],
    analyses: latestPerBackend(analyses.map(toAnalysisView)),
  };
}
