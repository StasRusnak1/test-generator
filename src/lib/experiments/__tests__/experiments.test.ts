import { describe, expect, it } from "vitest";
import type { CaptureResult, ExperimentGenerationSpec } from "@/lib/ai/generation-pipeline";
import {
  analysisConfigFor,
  conditionIdOf,
  expandConditions,
  experimentConfigSha256,
  parseExperimentConfig,
  type ExperimentConfig,
} from "@/lib/experiments/experiment-config";
import {
  buildExportJson,
  buildExportRows,
  CSV_COLUMNS,
  promptTruncationSuspected,
  rowsToCsv,
  type ExperimentExportInput,
} from "@/lib/experiments/export";
import { generationSpec, runExperiment, type PreparedSource, type RunnerDeps } from "@/lib/experiments/runner";
import type { GenerationOutcome, GenerationRunRecord } from "@/lib/generation-runs/generation-run-record";
import { analyzeRunRecord, judgeEvidenceFromDetails, selectStoredJudgeEvidence, type AnalyzableRun } from "@/lib/quality/analyze-run";
import { analysisConfigHash, DEFAULT_ANALYSIS_CONFIG } from "@/lib/quality/config";
import { QWEN3_EMBEDDING_V1_CONFIG } from "@/lib/quality/similarity/qwen3-embedding";
import type { AiGeneratedTestBundle } from "@/types/test";

const DIGEST = "500a1f067a9f782620b40bee6f7b0c89e17ae61f686b92c24933e4ca4b2b8b41";

function rawConfig(overrides: Record<string, unknown> = {}) {
  return {
    id: "ch3-test",
    ownerEmail: "owner@example.com",
    repeats: 2,
    generation: { temperature: 0.7, maxTokens: 4096, seed: 42, difficulty: "medium", questionCount: 5, questionTypes: ["single_choice"], excerptMaxChars: 12000 },
    generators: [
      { id: "qwen3-8b", provider: "ollama", model: "qwen3:8b", modelDigest: DIGEST, numCtx: 16384 },
      { id: "gpt", provider: "openai", model: "gpt-4o-mini-2024-07-18" },
    ],
    promptVariants: ["basic@1", "structured@1", "few-shot@1"],
    sources: [{ id: "sich", file: "sources/a.txt", topic: "Січ" }, { id: "kyiv", file: "sources/b.txt", topic: "Київ" }],
    ...overrides,
  };
}

describe("experiment config", () => {
  it("parses with defaults: both analysis backends, 3 infra attempts", () => {
    const c = parseExperimentConfig(rawConfig());
    expect(c.analysis.backends).toEqual(["tfidf@1", "qwen3-embedding@1"]);
    expect(c.maxInfrastructureAttempts).toBe(3);
    expect(c.generation.descriptionMaxChars).toBe(6000);
  });

  it.each<[string, Record<string, unknown>, RegExp]>([
    ["unsupported provider", { generators: [{ id: "hf", provider: "huggingface", model: "openai/gpt-oss-120b:groq" }] }, /provider/],
    ["Ollama without digest", { generators: [{ id: "o", provider: "ollama", model: "qwen3:8b", numCtx: 8192 }] }, /requires modelDigest/],
    ["Ollama without numCtx", { generators: [{ id: "o", provider: "ollama", model: "qwen3:8b", modelDigest: DIGEST }] }, /requires numCtx/],
    ["unknown prompt variant", { promptVariants: ["baseline@1"] }, /promptVariants/],
    ["duplicate generator ids", { generators: [{ id: "g", provider: "openai", model: "a" }, { id: "g", provider: "openai", model: "b" }] }, /duplicate generators/],
    ["unknown backend", { analysis: { backends: ["bert@1"] } }, /backends/],
  ])("rejects %s", (_label, overrides, message) => {
    expect(() => parseExperimentConfig(rawConfig(overrides))).toThrow(message);
  });

  it("config hash is canonical (key order independent) and changes with parameters", () => {
    const a = parseExperimentConfig(rawConfig());
    const reordered = parseExperimentConfig(Object.fromEntries(Object.entries(rawConfig()).reverse()));
    expect(experimentConfigSha256(reordered)).toBe(experimentConfigSha256(a));
    const b = parseExperimentConfig(rawConfig({ repeats: 3 }));
    expect(experimentConfigSha256(b)).not.toBe(experimentConfigSha256(a));
  });

  it("expands the full factorial design deterministically", () => {
    const conditions = expandConditions(parseExperimentConfig(rawConfig()));
    expect(conditions).toHaveLength(2 * 2 * 3);
    expect(conditions[0]!.conditionId).toBe(conditionIdOf("qwen3-8b", "basic@1", "sich"));
    expect(new Set(conditions.map((c) => c.conditionId)).size).toBe(12);
  });

  it("analysis configs differ only in the semantic backend", () => {
    const tfidf = analysisConfigFor("tfidf@1");
    const embedding = analysisConfigFor("qwen3-embedding@1");
    expect(tfidf).toEqual(DEFAULT_ANALYSIS_CONFIG);
    expect({ ...embedding, similarity: tfidf.similarity }).toEqual(tfidf);
    expect(embedding.similarity).toEqual(QWEN3_EMBEDDING_V1_CONFIG);
    expect(analysisConfigHash(tfidf)).not.toBe(analysisConfigHash(embedding));
  });
});

describe("generationSpec", () => {
  it("maps fixed experiment parameters and the generator to an explicit spec", () => {
    const config = parseExperimentConfig(rawConfig());
    const condition = expandConditions(config)[0]!;
    expect(generationSpec(config, "sha", condition, 1, 2)).toEqual({
      info: { id: "ch3-test", configSha256: "sha", conditionId: condition.conditionId, generatorId: "qwen3-8b", promptVariant: "basic@1", sourceId: "sich", repeatIndex: 1, attempt: 2 },
      provider: "ollama",
      override: { model: "qwen3:8b", temperature: 0.7, maxTokens: 4096, seed: 42, numCtx: 16384 },
      variant: "basic@1",
      limits: { excerptMaxChars: 12000, descriptionMaxChars: 6000 },
      modelDigest: DIGEST,
    });
  });

  it("derives the effective seed from baseSeed + repeatIndex, identical across conditions", () => {
    const generation: Record<string, unknown> = { ...rawConfig().generation, baseSeed: 42 };
    delete generation.seed;
    const config = parseExperimentConfig(rawConfig({ repeats: 3, generation }));
    for (const condition of expandConditions(config)) {
      expect([0, 1, 2].map((r) => generationSpec(config, "sha", condition, r, 1).override.seed)).toEqual([42, 43, 44]);
    }
  });

  it("rejects seed together with baseSeed", () => {
    const config = rawConfig();
    expect(() => parseExperimentConfig({ ...config, generation: { ...config.generation, baseSeed: 42 } })).toThrow(/either generation.seed or generation.baseSeed/);
  });
});

/** Фейкові залежності раннера в пам'яті */
function fakeDeps(script: (spec: ExperimentGenerationSpec) => GenerationOutcome, opts: { analyzeError?: string; existing?: Map<string, GenerationOutcome> } = {}) {
  const saved: GenerationRunRecord[] = [];
  const generated: { spec: ExperimentGenerationSpec; documentText?: string }[] = [];
  const analyzed: { runId: string; backend: string; similarity: string }[] = [];
  const deps: RunnerDeps = {
    async generate(params, spec) {
      generated.push({ spec, documentText: params.documentText });
      const outcome = script(spec);
      const record = { outcome, experiment: spec.info, response: { status: outcome === "infrastructure_failed" ? "network_error" : "ok", errorMessage: "down" } } as unknown as GenerationRunRecord;
      return { outcome: { ok: false, error: null }, record } as CaptureResult<AiGeneratedTestBundle>;
    },
    async saveRun(record) {
      saved.push(record);
      return `run${saved.length}`;
    },
    async findCompletedRun(key) {
      const outcome = opts.existing?.get(`${key.conditionId}#${key.repeatIndex}`);
      return outcome ? { runId: `old-${key.conditionId}-${key.repeatIndex}`, outcome, attempt: 1 } : null;
    },
    async countAttempts() {
      return 0;
    },
    async analyze(runId, backend, config) {
      if (opts.analyzeError && backend === "qwen3-embedding@1") {
        throw new Error(opts.analyzeError);
      }
      analyzed.push({ runId, backend, similarity: config.similarity.backend });
      return { status: "analyzed", analysisId: `a-${runId}-${backend}` };
    },
  };
  return { deps, saved, generated, analyzed };
}

function smallConfig(overrides: Record<string, unknown> = {}): ExperimentConfig {
  return parseExperimentConfig(
    rawConfig({ repeats: 1, generators: [{ id: "gpt", provider: "openai", model: "gpt-4o-mini" }], promptVariants: ["basic@1", "few-shot@1"], sources: [{ id: "sich", file: "a.txt", topic: "Січ" }], ...overrides }),
  );
}
const SOURCES: PreparedSource[] = [{ sourceId: "sich", documentText: "Текст джерела ".repeat(10), file: { filename: "a.txt", extension: "txt" } }];

describe("runExperiment", () => {
  it("generates every condition × repeat, analyses with both backends, never edits tests", async () => {
    const { deps, saved, generated, analyzed } = fakeDeps(() => "succeeded");
    const report = await runExperiment(smallConfig({ repeats: 2 }), "sha", SOURCES, deps);
    expect(saved).toHaveLength(4);
    expect(generated.map((g) => [g.spec.info.repeatIndex, g.spec.variant])).toEqual([[0, "basic@1"], [0, "few-shot@1"], [1, "basic@1"], [1, "few-shot@1"]]);
    expect(generated.every((g) => g.documentText === SOURCES[0]!.documentText)).toBe(true);
    expect(analyzed.map((a) => [a.backend, a.similarity])).toEqual(
      Array.from({ length: 4 }, () => [["tfidf@1", "tfidf"], ["qwen3-embedding@1", "embedding"]]).flat(),
    );
    expect(report.counts).toMatchObject({ succeeded: 4, infrastructure_failed: 0, analysisErrors: 0 });
    expect(report.items[0]!.analyses).toEqual({
      "tfidf@1": { status: "analyzed", analysisId: "a-run1-tfidf@1" },
      "qwen3-embedding@1": { status: "analyzed", analysisId: "a-run1-qwen3-embedding@1" },
    });
  });

  it("infrastructure failures are separate runs and retried; model failures are not retried", async () => {
    let calls = 0;
    const { deps, saved } = fakeDeps((spec) => {
      calls++;
      if (spec.variant === "basic@1") return spec.info.attempt < 3 ? "infrastructure_failed" : "generation_failed";
      return "normalization_failed";
    });
    const report = await runExperiment(smallConfig(), "sha", SOURCES, deps);
    expect(calls).toBe(4);
    expect(saved.map((r) => [r.experiment?.promptVariant, r.experiment?.attempt, r.outcome])).toEqual([
      ["basic@1", 1, "infrastructure_failed"],
      ["basic@1", 2, "infrastructure_failed"],
      ["basic@1", 3, "generation_failed"],
      ["few-shot@1", 1, "normalization_failed"],
    ]);
    expect(report.items[0]).toMatchObject({ outcome: "generation_failed", attempt: 3, runId: "run3", infrastructureFailedRunIds: ["run1", "run2"] });
    expect(report.items[0]!.analyses["tfidf@1"]).toMatchObject({ status: "analyzed" });
  });

  it("gives up after maxInfrastructureAttempts without analysing", async () => {
    const { deps, analyzed } = fakeDeps(() => "infrastructure_failed");
    const report = await runExperiment(smallConfig({ maxInfrastructureAttempts: 2 }), "sha", SOURCES, deps);
    expect(report.items[0]).toMatchObject({ outcome: "infrastructure_failed", runId: null, infrastructureFailedRunIds: ["run1", "run2"] });
    expect(analyzed).toHaveLength(0);
    expect(report.counts.infrastructure_failed).toBe(2);
  });

  it("resumes completed runs without regenerating, and still analyses them", async () => {
    const config = smallConfig();
    const existing = new Map([[`${conditionIdOf("gpt", "basic@1", "sich")}#0`, "succeeded" as const]]);
    const { deps, saved, analyzed } = fakeDeps(() => "succeeded", { existing });
    const report = await runExperiment(config, "sha", SOURCES, deps);
    expect(saved).toHaveLength(1);
    expect(report.items[0]).toMatchObject({ resumed: true, runId: "old-gpt|basic@1|sich-0" });
    expect(analyzed.filter((a) => a.runId.startsWith("old-"))).toHaveLength(2);
  });

  it("an analysis error is recorded and the experiment continues", async () => {
    const { deps } = fakeDeps(() => "succeeded", { analyzeError: "Ollama down" });
    const report = await runExperiment(smallConfig(), "sha", SOURCES, deps);
    expect(report.items).toHaveLength(2);
    expect(report.items[0]!.analyses["qwen3-embedding@1"]).toEqual({ status: "error", message: "Ollama down" });
    expect(report.counts.analysisErrors).toBe(2);
  });

  it("a failed save stops the experiment (runs are never lost silently)", async () => {
    const { deps } = fakeDeps(() => "succeeded");
    deps.saveRun = async () => {
      throw new Error("db down");
    };
    await expect(runExperiment(smallConfig(), "sha", SOURCES, deps)).rejects.toThrow("db down");
  });
});

describe("export", () => {
  const hashes = { "tfidf@1": "h-tfidf", "qwen3-embedding@1": "h-emb" };
  const run = (id: string, outcome: string, extra: Record<string, unknown> = {}) => ({
    _id: id,
    outcome,
    experiment: { id: "exp", conditionId: "g|basic@1|s", generatorId: "g", promptVariant: "basic@1", sourceId: "s", repeatIndex: 0, attempt: 1 },
    llm: { provider: "ollama", requestedModel: "qwen3:8b", resolvedModel: "qwen3:8b", params: { numCtx: 16384 } },
    prompt: { variantId: "basic", variantVersion: 1, variantSha256: "v".repeat(64) },
    response: { usage: { promptTokens: 1200 } },
    ...extra,
  });
  const analysis = (runId: string, configHash: string, q: number | null) => ({
    _id: `a-${configHash}`,
    generationRunId: runId,
    configHash,
    metrics: {
      format: { status: "ok", value: 1 },
      relevance: { status: "ok", value: 0.5 },
      diversity: { status: "ok", value: 0.6 },
      distractors: { status: q === null ? "error" : "ok", value: q === null ? null : 0.7, details: { judgeMatchesGeneratorModel: false } },
    },
    aggregate: { status: q === null ? "not_applicable" : "ok", value: q },
  });
  const input: ExperimentExportInput = {
    experimentId: "exp",
    configSha256: "sha",
    config: {},
    analysisConfigHashes: hashes,
    runs: [run("r1", "succeeded"), { ...run("r0", "infrastructure_failed"), experiment: { ...run("r0", "x").experiment, attempt: 0 } }],
    analyses: [analysis("r1", "h-tfidf", 0.7), analysis("r1", "h-emb", null)],
  };

  it("one row per run × backend, infrastructure failures kept and flagged", () => {
    const rows = buildExportRows(input);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => [r.run_id, r.analysis_backend, r.analysis_status])).toEqual([
      ["r0", "tfidf@1", "skipped"],
      ["r0", "qwen3-embedding@1", "skipped"],
      ["r1", "tfidf@1", "analyzed"],
      ["r1", "qwen3-embedding@1", "analyzed"],
    ]);
    expect(rows[0]).toMatchObject({ infrastructure_failure: true, S_format: null, Q_T: null });
    expect(rows[2]).toMatchObject({
      experiment_id: "exp",
      condition_id: "g|basic@1|s",
      generator_model: "qwen3:8b",
      prompt_variant: "basic@1",
      repeat_index: 0,
      generation_outcome: "succeeded",
      S_format: 1,
      S_relevance: 0.5,
      S_diversity: 0.6,
      S_distractors: 0.7,
      Q_T: 0.7,
      Q_T_status: "ok",
      judge_matches_generator_model: false,
    });
    expect(rows[3]).toMatchObject({ S_distractors: null, S_distractors_status: "error", Q_T_status: "not_applicable" });
  });

  it("CSV has the documented header and escapes values", () => {
    const csv = rowsToCsv([{ ...buildExportRows(input)[2]!, condition_id: 'a,"b"' }]);
    const [header, line] = csv.trim().split("\n");
    expect(header).toBe(CSV_COLUMNS.join(","));
    expect(line).toContain('"a,""b"""');
    for (const col of ["S_format", "S_relevance", "S_diversity", "S_distractors", "Q_T", "prompt_variant", "repeat_index", "generation_outcome", "analysis_backend", "generator_model", "source_id"]) {
      expect(CSV_COLUMNS).toContain(col);
    }
  });

  it("flags possible Ollama prompt truncation", () => {
    expect(promptTruncationSuspected(run("x", "succeeded", { response: { usage: { promptTokens: 16384 } } }))).toBe(true);
    expect(promptTruncationSuspected(run("x", "succeeded"))).toBe(false);
  });

  it("JSON contains config, all runs and full analyses per backend", () => {
    const json = buildExportJson(input, "2026-10-17T00:00:00Z");
    expect(json.experiment).toMatchObject({ id: "exp", configSha256: "sha", analysisConfigHashes: hashes });
    expect(json.runs.map((r) => r.runId)).toEqual(["r0", "r1"]);
    expect(json.runs[1]!.analyses["tfidf@1"]).toMatchObject({ analysisId: "a-h-tfidf", aggregate: { value: 0.7 } });
    expect(json.runs[0]!.analyses["tfidf@1"]).toBeNull();
  });
});

describe("judge evidence shared across semantic backends", () => {
  it("selects stored evidence by run + distractors config, independent of the similarity backend", () => {
    const details = { perQuestion: [{ questionIndex: 0, judge: { requestSha256: "x", rawResponse: "{}", parsed: {}, valid: true, diagnostics: [], reused: false } }] };
    const tfidfAnalysis = { config: { distractors: DEFAULT_ANALYSIS_CONFIG.distractors }, metrics: { distractors: { details } } };
    const selected = selectStoredJudgeEvidence([tfidfAnalysis as never], analysisConfigFor("qwen3-embedding@1").distractors);
    expect(selected?.byQuestion.get(0)?.rawResponse).toBe("{}");
    const otherJudge = { ...DEFAULT_ANALYSIS_CONFIG.distractors, judge: { ...DEFAULT_ANALYSIS_CONFIG.distractors.judge, promptSha256: "0".repeat(64) } };
    expect(selectStoredJudgeEvidence([tfidfAnalysis as never], otherJudge)).toBeUndefined();
    expect(judgeEvidenceFromDetails(undefined)).toBeUndefined();
  });
});

describe("S_format scope by output contract (R3)", () => {
  const raw = JSON.stringify({ title: "Т", topic: "Т", description: "О", difficulty: "medium", questionTypes: ["single_choice"], questionCount: 1, questions: [{ id: "q1", type: "single_choice", text: "П?", options: ["А", "Б", "В"], correctAnswers: ["А"], explanation: "e" }] });
  const run = (variantId: string): AnalyzableRun => ({
    outcome: "succeeded",
    kind: "full",
    request: { mode: "topic", topic: "Т", description: "", difficulty: "medium", questionCount: 1, questionTypes: ["single_choice"] },
    response: { status: "ok", rawText: raw },
    prompt: { variantId, variantVersion: 1, excerptMaxChars: 1, descriptionMaxChars: 1, systemPrompt: "", userPrompt: "", messagesSha256: "" },
  });

  it.each(["basic", "structured", "few-shot", "baseline"])("%s@1 is scored by format-checks@2", async (variantId) => {
    const result = await analyzeRunRecord(run(variantId), DEFAULT_ANALYSIS_CONFIG);
    expect(result.status === "analyzed" && result.record.metrics.format).toMatchObject({ status: "ok", value: 1 });
  });

  it("unknown variant is not_applicable", async () => {
    const result = await analyzeRunRecord(run("mystery"), DEFAULT_ANALYSIS_CONFIG);
    expect(result.status === "analyzed" && result.record.metrics.format.status).toBe("not_applicable");
  });
});
