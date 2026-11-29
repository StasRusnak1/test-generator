/**
 * Ядро експериментального раннера (розділ 3). Усі побічні дії — через залежності,
 * тому логіку можна тестувати без БД і провайдерів.
 *
 * Для кожного repeatIndex і кожної умови: генерація через наявний конвеєр → збереження
 * GenerationRun → автоматичний аналіз кожним бекендом. Тести не редагуються між генерацією
 * та аналізом. Інфраструктурні збої (S2) фіксуються окремими запусками й повторюються.
 */
import type { CaptureResult, ExperimentGenerationSpec, SourceFileInfo } from "@/lib/ai/generation-pipeline";
import {
  analysisConfigFor,
  effectiveSeed,
  expandConditions,
  type AnalysisBackend,
  type ExperimentCondition,
  type ExperimentConfig,
} from "@/lib/experiments/experiment-config";
import type { GenerationOutcome, GenerationRunRecord } from "@/lib/generation-runs/generation-run-record";
import type { AnalysisConfig } from "@/lib/quality/types";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import type { AiGeneratedTestBundle } from "@/types/test";

export type PreparedSource = {
  sourceId: string;
  /** documentText після prepareDocumentTextForAi (як у маршруті generate-from-file) */
  documentText: string;
  file: SourceFileInfo;
};

export type RunKey = {
  experimentId: string;
  configSha256: string;
  conditionId: string;
  repeatIndex: number;
};

export type AnalysisOutcome =
  | { status: "analyzed"; analysisId: string }
  | { status: "skipped" | "not_found" }
  | { status: "error"; message: string };

export type RunnerDeps = {
  generate(
    params: GenerateTestRequest,
    spec: ExperimentGenerationSpec,
    file: SourceFileInfo,
  ): Promise<CaptureResult<AiGeneratedTestBundle>>;
  /** Має кинути помилку, якщо запис не збережено: експеримент не може втрачати запуски */
  saveRun(record: GenerationRunRecord): Promise<string>;
  /** Наявний запуск без інфраструктурного збою (для відновлення) */
  findCompletedRun(key: RunKey): Promise<{ runId: string; outcome: GenerationOutcome; attempt: number } | null>;
  /** Кількість уже збережених спроб (для нумерації attempt після відновлення) */
  countAttempts(key: RunKey): Promise<number>;
  analyze(runId: string, backend: AnalysisBackend, config: AnalysisConfig): Promise<AnalysisOutcome>;
  log?(line: string): void;
};

export type RunnerItem = {
  conditionId: string;
  generatorId: string;
  promptVariant: string;
  sourceId: string;
  repeatIndex: number;
  /** Запуск, що використовується в аналізі (без інфраструктурного збою); null — усі спроби впали */
  runId: string | null;
  outcome: GenerationOutcome;
  attempt: number | null;
  infrastructureFailedRunIds: string[];
  resumed: boolean;
  analyses: Partial<Record<AnalysisBackend, AnalysisOutcome>>;
};

export type RunnerReport = {
  experimentId: string;
  configSha256: string;
  items: RunnerItem[];
  counts: Record<GenerationOutcome, number> & { analysisErrors: number };
};

function generationParams(config: ExperimentConfig, condition: ExperimentCondition, documentText: string): GenerateTestRequest {
  const g = config.generation;
  return {
    topic: condition.source.topic,
    description: condition.source.description,
    difficulty: g.difficulty,
    questionCount: g.questionCount,
    questionTypes: g.questionTypes,
    documentText,
  };
}

export function generationSpec(
  config: ExperimentConfig,
  configSha256: string,
  condition: ExperimentCondition,
  repeatIndex: number,
  attempt: number,
): ExperimentGenerationSpec {
  const { generator } = condition;
  const g = config.generation;
  const seed = effectiveSeed(config, repeatIndex);
  return {
    info: {
      id: config.id,
      configSha256,
      conditionId: condition.conditionId,
      generatorId: generator.id,
      promptVariant: condition.promptVariant,
      sourceId: condition.source.id,
      repeatIndex,
      attempt,
    },
    provider: generator.provider,
    override: {
      model: generator.model,
      ...(generator.baseUrl ? { baseUrl: generator.baseUrl } : {}),
      temperature: g.temperature,
      maxTokens: g.maxTokens,
      ...(seed !== undefined ? { seed } : {}),
      ...(generator.numCtx !== undefined ? { numCtx: generator.numCtx } : {}),
      ...(generator.think !== undefined ? { think: generator.think } : {}),
    },
    variant: condition.promptVariant,
    limits: { excerptMaxChars: g.excerptMaxChars, descriptionMaxChars: g.descriptionMaxChars },
    ...(generator.modelDigest ? { modelDigest: generator.modelDigest.replace(/^sha256:/i, "").toLowerCase() } : {}),
  };
}

export async function runExperiment(
  config: ExperimentConfig,
  configSha256: string,
  sources: PreparedSource[],
  deps: RunnerDeps,
): Promise<RunnerReport> {
  const log = deps.log ?? (() => {});
  const sourceById = new Map(sources.map((s) => [s.sourceId, s]));
  const conditions = expandConditions(config);
  const items: RunnerItem[] = [];

  for (let repeatIndex = 0; repeatIndex < config.repeats; repeatIndex++) {
    for (const condition of conditions) {
      const source = sourceById.get(condition.source.id);
      if (!source) {
        throw new Error(`Source ${condition.source.id} was not prepared`);
      }
      const key: RunKey = { experimentId: config.id, configSha256, conditionId: condition.conditionId, repeatIndex };
      const label = `[r${repeatIndex}] ${condition.conditionId}`;
      const item: RunnerItem = {
        conditionId: condition.conditionId,
        generatorId: condition.generator.id,
        promptVariant: condition.promptVariant,
        sourceId: condition.source.id,
        repeatIndex,
        runId: null,
        outcome: "infrastructure_failed",
        attempt: null,
        infrastructureFailedRunIds: [],
        resumed: false,
        analyses: {},
      };

      const existing = await deps.findCompletedRun(key);
      if (existing) {
        Object.assign(item, { runId: existing.runId, outcome: existing.outcome, attempt: existing.attempt, resumed: true });
        log(`${label}: resumed ${existing.runId} (${existing.outcome})`);
      } else {
        const previousAttempts = await deps.countAttempts(key);
        for (let i = 0; i < config.maxInfrastructureAttempts; i++) {
          const attempt = previousAttempts + i + 1;
          const spec = generationSpec(config, configSha256, condition, repeatIndex, attempt);
          const { record } = await deps.generate(generationParams(config, condition, source.documentText), spec, source.file);
          const runId = await deps.saveRun(record);
          item.attempt = attempt;
          item.outcome = record.outcome;
          if (record.outcome === "infrastructure_failed") {
            item.infrastructureFailedRunIds.push(runId);
            log(`${label}: attempt ${attempt} infrastructure_failed (${record.response.errorMessage ?? "unknown"})`);
            continue;
          }
          item.runId = runId;
          log(`${label}: attempt ${attempt} ${record.outcome} → ${runId}`);
          break;
        }
      }

      // Автоматичний аналіз без будь-якого редагування згенерованого тесту
      if (item.runId) {
        for (const backend of config.analysis.backends) {
          let outcome: AnalysisOutcome;
          try {
            outcome = await deps.analyze(item.runId, backend, analysisConfigFor(backend));
          } catch (error) {
            outcome = { status: "error", message: error instanceof Error ? error.message : String(error) };
          }
          item.analyses[backend] = outcome;
          log(`${label}: ${backend} → ${outcome.status}${outcome.status === "error" ? ` (${outcome.message})` : ""}`);
        }
      }
      items.push(item);
    }
  }

  const counts = {
    succeeded: 0,
    normalization_failed: 0,
    generation_failed: 0,
    infrastructure_failed: 0,
    analysisErrors: 0,
  };
  for (const item of items) {
    counts[item.outcome] += 1;
    counts.analysisErrors += Object.values(item.analyses).filter((a) => a?.status === "error").length;
  }
  return { experimentId: config.id, configSha256, items, counts };
}
