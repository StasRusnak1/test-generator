import { describe, expect, it } from "vitest";
import { analysisConfigFor } from "@/lib/experiments/experiment-config";
import { buildExperimentSummary } from "@/lib/experiments/summary";
import { analysisBackendOf, toRunDetail, toRunListItem } from "@/lib/generation-runs/run-views";
import { analysisConfigHash } from "@/lib/quality/config";

const DIGEST = "0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0";

const config = {
  id: "ch3-test",
  description: "test",
  ownerEmail: "owner@example.com",
  repeats: 2,
  generation: { temperature: 0.7, maxTokens: 4096, baseSeed: 42, difficulty: "medium", questionCount: 2, questionTypes: ["single_choice"], excerptMaxChars: 1000 },
  generators: [
    { id: "qwen", provider: "ollama", model: "qwen3:4b-instruct", modelDigest: DIGEST, numCtx: 8192 },
    { id: "gemma", provider: "ollama", model: "gemma3:4b", modelDigest: DIGEST, numCtx: 8192 },
  ],
  promptVariants: ["basic@1"],
  sources: [{ id: "src", file: "a.txt", topic: "Тема" }],
};

const TFIDF = analysisConfigHash(analysisConfigFor("tfidf@1"));
const EMB = analysisConfigHash(analysisConfigFor("qwen3-embedding@1"));

const metric = (status: string, value: number | null) => ({ status, value });

function analysis(runId: string, configHash: string, values: (number | null)[], selfEval = false) {
  const [format, relevance, diversity, distractors] = values;
  const all = values.every((v) => v !== null);
  return {
    _id: `${runId}-${configHash.slice(0, 4)}`,
    generationRunId: runId,
    configHash,
    metrics: {
      format: metric("ok", format!),
      relevance: metric(relevance === null ? "not_applicable" : "ok", relevance!),
      diversity: metric(diversity === null ? "not_applicable" : "ok", diversity!),
      distractors: { ...metric(distractors === null ? "not_applicable" : "ok", distractors!), details: { judgeMatchesGeneratorModel: selfEval } },
    },
    aggregate: { status: all ? "ok" : "not_applicable", value: all ? values.reduce((s, v) => s! + v! * 0.25, 0) : null },
  };
}

const run = (id: string, generatorId: string, repeatIndex: number, attempt: number, outcome: string) => ({
  _id: id,
  outcome,
  experiment: { id: "ch3-test", conditionId: `${generatorId}|basic@1|src`, generatorId, promptVariant: "basic@1", sourceId: "src", repeatIndex, attempt },
});

describe("buildExperimentSummary", () => {
  const runs = [
    run("a1", "qwen", 0, 1, "infrastructure_failed"),
    run("a2", "qwen", 0, 2, "succeeded"),
    run("b", "qwen", 1, 1, "succeeded"),
    run("c", "gemma", 0, 1, "normalization_failed"),
  ];
  const analyses = [
    analysis("a2", EMB, [1, 0.8, 0.4, 0.6], true),
    analysis("a2", TFIDF, [1, 0.2, 0.9, 0.6], true),
    analysis("b", EMB, [0.9, 0.6, 0.2, 0.4], true),
    analysis("c", EMB, [0.1, null, null, null]),
  ];
  const summary = buildExperimentSummary(
    { experimentId: "ch3-test", configSha256: "sha", config, analysisConfigHashes: { "tfidf@1": TFIDF, "qwen3-embedding@1": EMB } },
    runs,
    analyses,
  );

  it("counts planned slots, the earliest completed run per slot and retries", () => {
    expect(summary.planned).toBe(4);
    expect(summary.completed).toBe(3);
    expect(summary.missingSlots).toBe(1);
    expect(summary.outcomes).toEqual({ succeeded: 2, normalization_failed: 1, generation_failed: 0 });
    expect(summary.infrastructureFailedAttempts).toBe(1);
    expect(summary.retriedSlots).toBe(1);
    expect(summary.seeds).toEqual([42, 43]);
    expect(summary.selfEvaluationRuns).toBe(2);
  });

  it("averages only ok metrics, embedding backend first", () => {
    expect(summary.backends.map((b) => b.backend)).toEqual(["qwen3-embedding@1", "tfidf@1"]);
    const emb = summary.backends[0]!;
    expect(emb.analyzedRuns).toBe(3);
    expect(emb.overall.format.mean).toBeCloseTo((1 + 0.9 + 0.1) / 3);
    expect(emb.overall.relevance).toEqual({ mean: 0.7, n: 2 });
    expect(emb.overall.aggregate.n).toBe(2);
    expect(emb.byGenerator.map((g) => [g.key, g.runs, g.averages.format.n])).toEqual([
      ["qwen", 2, 2],
      ["gemma", 1, 1],
    ]);
    expect(summary.backends[1]!.analyzedRuns).toBe(1);
  });
});

describe("run views", () => {
  it("detects the semantic backend from the stored analysis config", () => {
    expect(analysisBackendOf(analysisConfigFor("tfidf@1"))).toBe("tfidf@1");
    expect(analysisBackendOf(analysisConfigFor("qwen3-embedding@1"))).toBe("qwen3-embedding@1");
    expect(analysisBackendOf({ similarity: { backend: "embedding", id: "other@1" } })).toBeNull();
  });

  const stored = {
    _id: "r1",
    createdAt: new Date("2026-10-18T10:00:00Z"),
    origin: "app",
    kind: "full",
    outcome: "normalization_failed",
    request: { mode: "document", topic: "Т", description: "", difficulty: "medium", questionCount: 2, questionTypes: ["single_choice"] },
    llm: { provider: "ollama", requestedModel: "qwen3:4b-instruct", pinned: false, params: { temperature: 0.7 } },
    prompt: { variantId: "baseline", variantVersion: 1 },
    response: { status: "ok", rawText: "{}", usage: { promptTokens: 10, completionTokens: 5 } },
    parse: { status: "strict", repairs: [{ kind: "trimmed_whitespace" }], parsedJsonString: '{"questions":[{"text":"$q"}]}' },
    normalization: { status: "failed", transformations: [], errorMessage: "bad" },
    source: { filename: "a.txt", normalizedText: { chars: 50 }, excerpt: { text: "abc", chars: 3, truncated: false } },
  };

  it("builds list items and details without hiding failures", () => {
    const older = { _id: "x1", generationRunId: "r1", config: analysisConfigFor("tfidf@1"), createdAt: new Date("2026-10-18T10:01:00Z"), aggregate: { status: "not_applicable" }, metrics: {} };
    const newer = { ...older, _id: "x2", createdAt: new Date("2026-10-18T10:05:00Z") };
    const item = toRunListItem(stored, [older, newer]);
    expect(item).toMatchObject({ outcome: "normalization_failed", model: "qwen3:4b-instruct", promptVariant: "baseline@1", sourceLabel: "a.txt" });
    expect(item.analyses.map((a) => a.analysisId)).toEqual(["x2"]);
    expect(item.analyses[0]!.metrics.format.status).toBe("error");

    const detail = toRunDetail(stored, []);
    expect(detail.rawQuestions).toEqual([{ text: "$q" }]);
    expect(detail.parse.repairs).toEqual(["trimmed_whitespace"]);
    expect(detail.source).toMatchObject({ excerptText: "abc", totalChars: 50 });
    expect(detail.normalization).toEqual({ status: "failed", errorMessage: "bad", transformationCount: 0 });
  });
});
