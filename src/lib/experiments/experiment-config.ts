/**
 * Конфігурація експерименту розділу 3 (docs/quality-analysis.md §13).
 * Умова = генератор × варіант промпту × джерело; кожна умова повторюється repeats разів.
 * Параметри генерації фіксовані для всього експерименту; генератори задаються лише конфігурацією.
 */
import { z } from "zod";
import { EXPERIMENT_PROMPT_VARIANTS } from "@/lib/ai/prompt-variants";
import { canonicalJson, DEFAULT_ANALYSIS_CONFIG } from "@/lib/quality/config";
import { QWEN3_EMBEDDING_V1_CONFIG } from "@/lib/quality/similarity/qwen3-embedding";
import type { AnalysisConfig } from "@/lib/quality/types";
import { sha256 } from "@/lib/utils/hash";

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, "use letters, digits, . _ -");

const generatorSchema = z
  .object({
    id,
    provider: z.enum(["openai", "ollama"]),
    model: z.string().min(1),
    baseUrl: z.string().url().optional(),
    /** Ollama: обов'язковий digest моделі (перевіряється перед запуском) */
    modelDigest: z.string().regex(/^(sha256:)?[0-9a-f]{64}$/i).optional(),
    /** Ollama: обов'язковий num_ctx, щоб промпт не обрізався мовчки */
    numCtx: z.number().int().positive().optional(),
    think: z.boolean().optional(),
  })
  .superRefine((g, ctx) => {
    if (g.provider === "ollama") {
      if (!g.modelDigest) {
        ctx.addIssue({ code: "custom", message: "Ollama generator requires modelDigest (D22)", path: ["modelDigest"] });
      }
      if (!g.numCtx) {
        ctx.addIssue({ code: "custom", message: "Ollama generator requires numCtx so prompts are not truncated silently", path: ["numCtx"] });
      }
    }
  });

const sourceSchema = z.object({
  id,
  /** Шлях до .pdf/.docx/.txt відносно файлу конфігурації або абсолютний */
  file: z.string().min(1),
  topic: z.string().min(1),
  description: z.string().max(6000).default(""),
});

export const ANALYSIS_BACKENDS = ["tfidf@1", "qwen3-embedding@1"] as const;
export type AnalysisBackend = (typeof ANALYSIS_BACKENDS)[number];

export const experimentConfigSchema = z
  .object({
    id,
    description: z.string().default(""),
    /** Власник збережених запусків (User.email) */
    ownerEmail: z.string().email(),
    repeats: z.number().int().min(1).max(100),
    generation: z.object({
      temperature: z.number().min(0).max(2),
      maxTokens: z.number().int().positive(),
      /** Один seed для всіх повторів */
      seed: z.number().int().optional(),
      /** Розклад seed за повторами: ефективний seed = baseSeed + repeatIndex (взаємовиключно із seed) */
      baseSeed: z.number().int().optional(),
      difficulty: z.enum(["easy", "medium", "hard"]),
      questionCount: z.number().int().min(1).max(50),
      questionTypes: z.array(z.enum(["single_choice", "multiple_choice", "true_false", "short_answer"])).min(1),
      /** Однаковий для всіх генераторів (O2): уривок, який бачить модель */
      excerptMaxChars: z.number().int().positive(),
      descriptionMaxChars: z.number().int().positive().default(6000),
    }),
    generators: z.array(generatorSchema).min(1),
    promptVariants: z.array(z.enum(EXPERIMENT_PROMPT_VARIANTS)).min(1),
    sources: z.array(sourceSchema).min(1),
    analysis: z
      .object({ backends: z.array(z.enum(ANALYSIS_BACKENDS)).min(1) })
      .default({ backends: [...ANALYSIS_BACKENDS] }),
    /** Скільки разів пробувати repeatIndex після інфраструктурних збоїв (S2) */
    maxInfrastructureAttempts: z.number().int().min(1).max(10).default(3),
  })
  .superRefine((c, ctx) => {
    const dup = (values: string[], path: string) => {
      const seen = new Set<string>();
      for (const v of values) {
        if (seen.has(v)) {
          ctx.addIssue({ code: "custom", message: `duplicate ${path}: ${v}`, path: [path] });
        }
        seen.add(v);
      }
    };
    dup(c.generators.map((g) => g.id), "generators");
    dup(c.sources.map((s) => s.id), "sources");
    dup(c.promptVariants, "promptVariants");
    dup(c.analysis.backends, "analysis.backends");
    if (c.generation.seed !== undefined && c.generation.baseSeed !== undefined) {
      ctx.addIssue({ code: "custom", message: "use either generation.seed or generation.baseSeed, not both", path: ["generation", "baseSeed"] });
    }
  });

export type ExperimentConfig = z.infer<typeof experimentConfigSchema>;
export type GeneratorConfig = ExperimentConfig["generators"][number];
export type SourceConfig = ExperimentConfig["sources"][number];

export function parseExperimentConfig(raw: unknown): ExperimentConfig {
  return experimentConfigSchema.parse(raw);
}

/** SHA-256 канонічної (вже валідованої, з типовими значеннями) конфігурації */
export function experimentConfigSha256(config: ExperimentConfig): string {
  return sha256(canonicalJson(config));
}

/** Ефективний seed повтору; зберігається в GenerationRun.llm.params.seed */
export function effectiveSeed(config: ExperimentConfig, repeatIndex: number): number | undefined {
  const g = config.generation;
  return g.baseSeed !== undefined ? g.baseSeed + repeatIndex : g.seed;
}

export type ExperimentCondition = {
  conditionId: string;
  generator: GeneratorConfig;
  promptVariant: ExperimentConfig["promptVariants"][number];
  source: SourceConfig;
};

export function conditionIdOf(generatorId: string, promptVariant: string, sourceId: string): string {
  return `${generatorId}|${promptVariant}|${sourceId}`;
}

/** Повний факторний план у детермінованому порядку: джерело → генератор → варіант */
export function expandConditions(config: ExperimentConfig): ExperimentCondition[] {
  return config.sources.flatMap((source) =>
    config.generators.flatMap((generator) =>
      config.promptVariants.map((promptVariant) => ({
        conditionId: conditionIdOf(generator.id, promptVariant, source.id),
        generator,
        promptVariant,
        source,
      })),
    ),
  );
}

/** Конфігурації аналізу: однакові в усьому, крім семантичного бекенду */
export function analysisConfigFor(backend: AnalysisBackend): AnalysisConfig {
  return backend === "qwen3-embedding@1"
    ? { ...DEFAULT_ANALYSIS_CONFIG, similarity: { ...QWEN3_EMBEDDING_V1_CONFIG } }
    : { ...DEFAULT_ANALYSIS_CONFIG };
}
