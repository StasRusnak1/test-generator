/**
 * Зведення експерименту для UI лише з наявних Experiment / GenerationRun / QualityAnalysis.
 * Для кожного слоту (умова × repeatIndex) використовується найраніший запуск без
 * інфраструктурного збою — так само, як у раннері (findCompletedRun).
 */
import {
  effectiveSeed,
  expandConditions,
  parseExperimentConfig,
  type AnalysisBackend,
} from "@/lib/experiments/experiment-config";
import type { StoredAnalysisDoc, StoredRunDoc } from "@/lib/generation-runs/run-views";
import type { MetricId } from "@/lib/quality/types";
import type {
  ExperimentBackendSummary,
  ExperimentGroupSummary,
  ExperimentSummary,
  MetricAverages,
} from "@/types/quality";

export type StoredExperimentDoc = {
  experimentId: string;
  configSha256: string;
  config: unknown;
  analysisConfigHashes: Partial<Record<AnalysisBackend, string>>;
  appCommit?: string;
  createdAt?: Date | string;
};

const METRICS: (MetricId | "aggregate")[] = ["format", "relevance", "diversity", "distractors", "aggregate"];

/** Порядок бекендів в UI: семантичний (embedding) першим */
const BACKEND_ORDER: AnalysisBackend[] = ["qwen3-embedding@1", "tfidf@1"];

function averages(analyses: StoredAnalysisDoc[]): MetricAverages {
  return Object.fromEntries(
    METRICS.map((m) => {
      const result = m === "aggregate" ? (a: StoredAnalysisDoc) => a.aggregate : (a: StoredAnalysisDoc) => a.metrics?.[m];
      const values = analyses
        .map(result)
        .filter((r) => r?.status === "ok" && typeof r.value === "number")
        .map((r) => r.value as number);
      return [m, { mean: values.length ? values.reduce((s, v) => s + v, 0) / values.length : null, n: values.length }];
    }),
  ) as MetricAverages;
}

function groupBy(
  pairs: { run: StoredRunDoc; analysis: StoredAnalysisDoc | undefined }[],
  keyOf: (run: StoredRunDoc) => string,
  order: string[],
): ExperimentGroupSummary[] {
  return order.map((key) => {
    const group = pairs.filter((p) => keyOf(p.run) === key);
    return {
      key,
      runs: group.length,
      averages: averages(group.flatMap((p) => (p.analysis ? [p.analysis] : []))),
    };
  });
}

export function buildExperimentSummary(
  experiment: StoredExperimentDoc,
  runs: StoredRunDoc[],
  analyses: StoredAnalysisDoc[],
): ExperimentSummary {
  const config = parseExperimentConfig(experiment.config);
  const planned = expandConditions(config).length * config.repeats;

  // Номери спроб у слоті зростають у порядку створення
  const sorted = [...runs].sort((a, b) => Number(a.experiment?.attempt ?? 0) - Number(b.experiment?.attempt ?? 0));
  const slots = new Map<string, StoredRunDoc[]>();
  for (const run of sorted) {
    const key = `${run.experiment?.conditionId}#${run.experiment?.repeatIndex}`;
    slots.set(key, [...(slots.get(key) ?? []), run]);
  }
  const used: StoredRunDoc[] = [];
  let retriedSlots = 0;
  for (const attempts of slots.values()) {
    const completed = attempts.find((r) => r.outcome !== "infrastructure_failed");
    if (completed) {
      used.push(completed);
    }
    if (attempts.length > 1) {
      retriedSlots += 1;
    }
  }

  const outcomes = { succeeded: 0, normalization_failed: 0, generation_failed: 0 };
  for (const run of used) {
    if (run.outcome in outcomes) {
      outcomes[run.outcome as keyof typeof outcomes] += 1;
    }
  }

  const analysisByKey = new Map(analyses.map((a) => [`${String(a.generationRunId)}|${a.configHash}`, a]));
  const backends: ExperimentBackendSummary[] = BACKEND_ORDER.filter((b) => experiment.analysisConfigHashes[b]).map(
    (backend) => {
      const hash = experiment.analysisConfigHashes[backend];
      const pairs = used.map((run) => ({ run, analysis: analysisByKey.get(`${String(run._id)}|${hash}`) }));
      const analyzed = pairs.flatMap((p) => (p.analysis ? [p.analysis] : []));
      return {
        backend,
        analyzedRuns: analyzed.length,
        overall: averages(analyzed),
        byGenerator: groupBy(pairs, (r) => r.experiment?.generatorId, config.generators.map((g) => g.id)),
        byPromptVariant: groupBy(pairs, (r) => r.experiment?.promptVariant, [...config.promptVariants]),
        bySource: groupBy(pairs, (r) => r.experiment?.sourceId, config.sources.map((s) => s.id)),
      };
    },
  );

  const selfEvaluationRuns = used.filter((run) =>
    analyses.some(
      (a) => String(a.generationRunId) === String(run._id) && a.metrics?.distractors?.details?.judgeMatchesGeneratorModel === true,
    ),
  ).length;

  return {
    experimentId: experiment.experimentId,
    description: config.description,
    createdAt: experiment.createdAt instanceof Date ? experiment.createdAt.toISOString() : String(experiment.createdAt ?? ""),
    planned,
    completed: used.length,
    configSha256: experiment.configSha256,
    appCommit: experiment.appCommit ?? null,
    repeats: config.repeats,
    seeds: Array.from({ length: config.repeats }, (_, r) => effectiveSeed(config, r) ?? null),
    questionCount: config.generation.questionCount,
    questionTypes: config.generation.questionTypes,
    generators: config.generators.map((g) => ({
      id: g.id,
      provider: g.provider,
      model: g.model,
      modelDigest: g.modelDigest ?? null,
    })),
    promptVariants: [...config.promptVariants],
    sources: config.sources.map((s) => ({ id: s.id, topic: s.topic })),
    outcomes,
    missingSlots: planned - used.length,
    infrastructureFailedAttempts: runs.filter((r) => r.outcome === "infrastructure_failed").length,
    retriedSlots,
    selfEvaluationRuns,
    backends,
  };
}
