/**
 * Експорт результатів експерименту: CSV-зведення для розділу 3 і повний JSON.
 * Дані беруться лише з GenerationRun і QualityAnalysis (без дублювання при зберіганні).
 */
import type { AnalysisBackend } from "@/lib/experiments/experiment-config";

/* eslint-disable @typescript-eslint/no-explicit-any -- документи Mongo з Mixed-полями */
export type StoredRun = Record<string, any> & { _id: unknown };
export type StoredAnalysis = Record<string, any> & { _id: unknown; generationRunId: unknown; configHash: string };
/* eslint-enable @typescript-eslint/no-explicit-any */

export type ExperimentExportInput = {
  experimentId: string;
  configSha256: string;
  config: unknown;
  analysisConfigHashes: Partial<Record<AnalysisBackend, string>>;
  runs: StoredRun[];
  analyses: StoredAnalysis[];
};

export const CSV_COLUMNS = [
  "experiment_id",
  "config_sha256",
  "condition_id",
  "source_id",
  "generator_id",
  "provider",
  "generator_model",
  "prompt_variant",
  "prompt_variant_sha256",
  "repeat_index",
  "attempt",
  "run_id",
  "generation_outcome",
  "infrastructure_failure",
  "prompt_truncation_suspected",
  "analysis_backend",
  "analysis_id",
  "analysis_status",
  "S_format",
  "S_format_status",
  "S_relevance",
  "S_relevance_status",
  "S_diversity",
  "S_diversity_status",
  "S_distractors",
  "S_distractors_status",
  "Q_T",
  "Q_T_status",
  "judge_matches_generator_model",
] as const;

export type CsvRow = Record<(typeof CSV_COLUMNS)[number], string | number | boolean | null>;

const id = (v: unknown) => String(v);

/** Ollama обрізає промпт до num_ctx мовчки; збіг кількості токенів промпту з num_ctx — ознака обрізання */
export function promptTruncationSuspected(run: StoredRun): boolean {
  const numCtx = run.llm?.params?.numCtx;
  const promptTokens = run.response?.usage?.promptTokens;
  return run.llm?.provider === "ollama" && typeof numCtx === "number" && typeof promptTokens === "number" && promptTokens >= numCtx;
}

function analysesByRunAndHash(analyses: StoredAnalysis[]) {
  const map = new Map<string, StoredAnalysis>();
  for (const a of analyses) {
    map.set(`${id(a.generationRunId)}|${a.configHash}`, a);
  }
  return map;
}

function runSortKey(run: StoredRun): string {
  const e = run.experiment ?? {};
  return `${e.conditionId}|${String(e.repeatIndex).padStart(4, "0")}|${String(e.attempt).padStart(3, "0")}`;
}

export function buildExportRows(input: ExperimentExportInput): CsvRow[] {
  const byKey = analysesByRunAndHash(input.analyses);
  const backends = Object.keys(input.analysisConfigHashes) as AnalysisBackend[];
  const rows: CsvRow[] = [];
  for (const run of [...input.runs].sort((a, b) => runSortKey(a).localeCompare(runSortKey(b)))) {
    const e = run.experiment ?? {};
    const infra = run.outcome === "infrastructure_failed";
    for (const backend of backends) {
      const analysis = byKey.get(`${id(run._id)}|${input.analysisConfigHashes[backend]}`);
      const m = analysis?.metrics;
      const metric = (name: string) => m?.[name];
      rows.push({
        experiment_id: input.experimentId,
        config_sha256: input.configSha256,
        condition_id: e.conditionId ?? null,
        source_id: e.sourceId ?? null,
        generator_id: e.generatorId ?? null,
        provider: run.llm?.provider ?? null,
        generator_model: run.llm?.resolvedModel ?? run.llm?.requestedModel ?? null,
        prompt_variant: e.promptVariant ?? null,
        prompt_variant_sha256: run.prompt?.variantSha256 ?? null,
        repeat_index: e.repeatIndex ?? null,
        attempt: e.attempt ?? null,
        run_id: id(run._id),
        generation_outcome: run.outcome,
        infrastructure_failure: infra,
        prompt_truncation_suspected: promptTruncationSuspected(run),
        analysis_backend: backend,
        analysis_id: analysis ? id(analysis._id) : null,
        analysis_status: analysis ? "analyzed" : infra ? "skipped" : "missing",
        S_format: metric("format")?.value ?? null,
        S_format_status: metric("format")?.status ?? null,
        S_relevance: metric("relevance")?.value ?? null,
        S_relevance_status: metric("relevance")?.status ?? null,
        S_diversity: metric("diversity")?.value ?? null,
        S_diversity_status: metric("diversity")?.status ?? null,
        S_distractors: metric("distractors")?.value ?? null,
        S_distractors_status: metric("distractors")?.status ?? null,
        Q_T: analysis?.aggregate?.value ?? null,
        Q_T_status: analysis?.aggregate?.status ?? null,
        judge_matches_generator_model: metric("distractors")?.details?.judgeMatchesGeneratorModel ?? null,
      });
    }
  }
  return rows;
}

function csvCell(value: CsvRow[keyof CsvRow]): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function rowsToCsv(rows: CsvRow[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(CSV_COLUMNS.map((c) => csvCell(row[c])).join(","));
  }
  return `${lines.join("\n")}\n`;
}

/** Повні результати: конфігурація, усі запуски (зокрема інфраструктурні збої) і повні аналізи */
export function buildExportJson(input: ExperimentExportInput, exportedAt: string) {
  const byKey = analysesByRunAndHash(input.analyses);
  const backends = Object.keys(input.analysisConfigHashes) as AnalysisBackend[];
  return {
    exportedAt,
    experiment: {
      id: input.experimentId,
      configSha256: input.configSha256,
      config: input.config,
      analysisConfigHashes: input.analysisConfigHashes,
    },
    runs: [...input.runs]
      .sort((a, b) => runSortKey(a).localeCompare(runSortKey(b)))
      .map((run) => ({
        runId: id(run._id),
        createdAt: run.createdAt,
        experiment: run.experiment,
        outcome: run.outcome,
        promptTruncationSuspected: promptTruncationSuspected(run),
        llm: run.llm,
        prompt: {
          variantId: run.prompt?.variantId,
          variantVersion: run.prompt?.variantVersion,
          variantSha256: run.prompt?.variantSha256,
          outputContract: run.prompt?.outputContract,
          messagesSha256: run.prompt?.messagesSha256,
          excerptMaxChars: run.prompt?.excerptMaxChars,
        },
        request: run.request,
        // текст уривка однаковий для всіх запусків джерела; зберігаються його хеш і довжини
        source: run.source
          ? { ...run.source, excerpt: { ...run.source.excerpt, text: undefined } }
          : undefined,
        response: run.response,
        parse: run.parse ? { status: run.parse.status, recovery: run.parse.recovery, repairs: run.parse.repairs } : undefined,
        normalization: run.normalization
          ? { status: run.normalization.status, errorMessage: run.normalization.errorMessage, transformations: run.normalization.transformations }
          : undefined,
        analyses: Object.fromEntries(
          backends.map((backend) => {
            const a = byKey.get(`${id(run._id)}|${input.analysisConfigHashes[backend]}`);
            return [
              backend,
              a
                ? { analysisId: id(a._id), configHash: a.configHash, analyzerVersion: a.analyzerVersion, input: a.input, metrics: a.metrics, aggregate: a.aggregate }
                : null,
            ];
          }),
        ),
      })),
  };
}
