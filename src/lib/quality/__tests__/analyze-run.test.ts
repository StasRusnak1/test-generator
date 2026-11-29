import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockOllama } from "./helpers/ollama-mock";
import {
  aggregateMetrics,
  analyzeRunRecord,
  type AnalyzableRun,
} from "@/lib/quality/analyze-run";
import {
  analysisConfigHash,
  canonicalJson,
  DEFAULT_ANALYSIS_CONFIG,
} from "@/lib/quality/config";
import { QWEN3_EMBEDDING_V1_CONFIG } from "@/lib/quality/similarity/qwen3-embedding";
import type {
  AnalysisConfig,
  MetricResult,
  QualityAnalysisMetrics,
  QualityAnalysisRecord,
} from "@/lib/quality/types";

const EXCERPT =
  "Запорізька Січ була центром козацтва. Гетьман Богдан Хмельницький очолив повстання. " +
  "Переяславська рада відбулася у 1654 році.";

function q(n: number, text: string, extra: Record<string, unknown> = {}) {
  return {
    id: `q${n}`,
    type: "single_choice",
    text,
    options: [`A${n}`, `B${n}`, `C${n}`],
    correctAnswers: [`A${n}`],
    explanation: `Пояснення ${n}`,
    ...extra,
  };
}

const Q_SICH = q(1, "Чим була Запорізька Січ для козацтва?");
const Q_HETMAN = q(2, "Хто очолив повстання як гетьман?");

function rawTest(questions: unknown[], questionCount = 2) {
  return JSON.stringify({
    title: "Т",
    topic: "Т",
    description: "Опис",
    difficulty: "medium",
    questionTypes: ["single_choice"],
    questionCount,
    questions,
  });
}

function makeRun(overrides: Partial<AnalyzableRun> = {}, excerpt: string | null = EXCERPT): AnalyzableRun {
  return {
    outcome: "succeeded",
    kind: "full",
    request: {
      mode: excerpt === null ? "topic" : "document",
      topic: "Т",
      description: "",
      difficulty: "medium",
      questionCount: 2,
      questionTypes: ["single_choice"],
    },
    response: { status: "ok", rawText: rawTest([Q_SICH, Q_HETMAN]) },
    prompt: {
      variantId: "baseline",
      variantVersion: 1,
      excerptMaxChars: 45_000,
      descriptionMaxChars: 6000,
      systemPrompt: "s",
      userPrompt: "u",
      messagesSha256: "h",
    },
    ...(excerpt === null
      ? {}
      : {
          source: {
            extension: "pdf" as const,
            normalizedText: { chars: excerpt.length, sha256: "doc" },
            excerpt: {
              text: excerpt,
              start: 0 as const,
              end: excerpt.length,
              chars: excerpt.length,
              sha256: "excerpt-hash",
              truncated: false,
            },
          },
        }),
    ...overrides,
  };
}

async function analyzed(run: AnalyzableRun, config: AnalysisConfig = DEFAULT_ANALYSIS_CONFIG) {
  const result = await analyzeRunRecord(run, config);
  if (result.status !== "analyzed") {
    throw new Error(`expected analyzed, got ${result.status}`);
  }
  return result.record;
}

function withQuestions(questions: unknown[], questionCount = 2, outcome: AnalyzableRun["outcome"] = "succeeded") {
  const run = makeRun({ outcome, response: { status: "ok", rawText: rawTest(questions, questionCount) } });
  run.request = { ...run.request, questionCount };
  return run;
}

beforeEach(() => {
  // S_distractors завжди використовує qwen3-embedding@1 і distractor-judge@1 — лише мок
  mockOllama();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("analyzeRunRecord: record and S_format", () => {
  it("succeeded run: all four metrics ok; Q(T) = equal-weight sum", async () => {
    const record = await analyzed(makeRun());
    expect(record).toMatchObject({
      analyzerVersion: "quality-analysis@1",
      config: DEFAULT_ANALYSIS_CONFIG,
      configHash: analysisConfigHash(DEFAULT_ANALYSIS_CONFIG),
      metrics: {
        format: {
          status: "ok",
          value: 1,
          algorithm: { id: "format-checks", version: 2 },
          details: { failedGeneration: false, passed: 19, applicable: 19 },
        },
        relevance: { status: "ok", algorithm: { id: "max-chunk-similarity", version: 1 } },
        diversity: { status: "ok", algorithm: { id: "one-minus-mean-pairwise", version: 1 } },
        distractors: { status: "ok", algorithm: { id: "distractor-quality", version: 1 } },
      },
      aggregate: { status: "ok", missing: [] },
    });
    const m = record.metrics;
    expect(record.aggregate.value).toBeCloseTo(
      0.25 * (m.format.value! + m.relevance.value! + m.diversity.value! + m.distractors.value!),
      12,
    );
    expect(record.metrics.format.details?.checks).toHaveLength(22);
  });

  it("format-checks@1 stays reproducible when selected explicitly", async () => {
    const config: AnalysisConfig = { ...DEFAULT_ANALYSIS_CONFIG, formatChecks: { id: "format-checks", version: 1 } };
    const duplicate = withQuestions([Q_SICH, { ...Q_HETMAN, text: Q_SICH.text }]);
    const v1 = (await analyzed(duplicate, config)).metrics.format;
    const v2 = (await analyzed(duplicate)).metrics.format;
    expect(v1).toMatchObject({ algorithm: { version: 1 }, value: 1, details: { applicable: 18 } });
    expect(v1.details?.checks).toHaveLength(21);
    expect(v2).toMatchObject({ algorithm: { version: 2 }, details: { applicable: 19, passed: 18 } });
    expect(v2.value).toBeCloseTo(18 / 19, 12);
    expect(analysisConfigHash(config)).not.toBe(analysisConfigHash(DEFAULT_ANALYSIS_CONFIG));
  });

  it("persists chunker, representation and similarity backend in the config", async () => {
    const record = await analyzed(makeRun());
    expect(record.config).toMatchObject({
      representation: { id: "question_text", version: 1 },
      chunker: { id: "sentence-greedy", version: 1, targetChars: 1000, overlapSentences: 1, maxSentenceChars: 2000, locale: "uk" },
      similarity: { backend: "tfidf", version: 1, stopwords: "stopwords-uk@1", tokenizer: "unicode-word@1" },
      similarityMapping: "clamp01@1",
      diversity: { topPairs: 3 },
    });
  });

  it("generation_failed run: S_format = 0; relevance and diversity not_applicable", async () => {
    const record = await analyzed(makeRun({ outcome: "generation_failed", response: { status: "ok", rawText: "не JSON" } }));
    expect(record.metrics.format).toMatchObject({ status: "ok", value: 0, details: { failedGeneration: true } });
    expect(record.metrics.relevance).toMatchObject({ status: "not_applicable", reason: "generation_failed" });
    expect(record.metrics.diversity).toMatchObject({ status: "not_applicable", reason: "generation_failed" });
  });

  it("generation_failed with no content at all: S_format = 0", async () => {
    const record = await analyzed(makeRun({ outcome: "generation_failed", response: { status: "ok" } }));
    expect(record.metrics.format.value).toBe(0);
  });

  it.each([
    ["outcome", { outcome: "infrastructure_failed" as const, response: { status: "http_error" as const, httpStatus: 429 } }],
    ["response status", { response: { status: "network_error" as const } }],
  ])("infrastructure failure (%s) is skipped, not scored", async (_label, overrides) => {
    expect(await analyzeRunRecord(makeRun(overrides), DEFAULT_ANALYSIS_CONFIG)).toEqual({
      status: "skipped",
      reason: "infrastructure_failed",
    });
  });

  it("regenerate prompt: format-checks@1 not applicable", async () => {
    const run = makeRun({ kind: "regenerate", prompt: { ...makeRun().prompt, variantId: "regenerate-baseline" } });
    const record = await analyzed(run);
    expect(record.metrics.format).toMatchObject({ status: "not_applicable", value: null });
    expect(record.aggregate.missing).toContain("format");
  });

  it("records APP_COMMIT when set", async () => {
    vi.stubEnv("APP_COMMIT", "abc123");
    expect((await analyzed(makeRun())).appCommit).toBe("abc123");
  });
});

describe("S_relevance (tfidf@1)", () => {
  it("R(q) = max chunk sim01; mean over questions; best chunk recorded", async () => {
    const identical = q(1, EXCERPT);
    const oov = q(2, "Дракон летить");
    const record = await analyzed(withQuestions([identical, oov]));
    const rel = record.metrics.relevance;
    expect(rel.status).toBe("ok");
    expect(rel.details?.chunks).toEqual([{ index: 0, start: 0, end: EXCERPT.length, chars: EXCERPT.length }]);
    expect(rel.details?.perQuestion[0]).toMatchObject({ questionIndex: 0, bestChunkIndex: 0 });
    expect(rel.details?.perQuestion[0]!.similarity01).toBeCloseTo(1, 12);
    expect(rel.details?.perQuestion[1]).toEqual({ questionIndex: 1, bestChunkIndex: null, rawSimilarity: 0, similarity01: 0 });
    expect(rel.details?.zeroVectorQuestions).toEqual([1]);
    expect(rel.value).toBeCloseTo(0.5, 12);
    expect(rel.details?.similarity.backend).toBe("tfidf");
  });

  it("picks the best of several chunks", async () => {
    const long = Array.from({ length: 12 }, (_, i) => `Речення ${i} про Січ і козаків має сто символів для поділу на кілька частин тексту.`).join(" ");
    const excerpt = `${long} Переяславська рада відбулася у 1654 році.`;
    const run = makeRun({ response: { status: "ok", rawText: rawTest([q(1, "Коли відбулася Переяславська рада?"), Q_SICH]) } }, excerpt);
    const rel = (await analyzed(run)).metrics.relevance;
    const chunks = rel.details!.chunks;
    expect(chunks.length).toBeGreaterThan(1);
    expect(rel.details!.perQuestion[0]!.bestChunkIndex).toBe(chunks.length - 1);
  });

  it("uses only the first N positions (D27); extra items do not affect the score", async () => {
    const base = await analyzed(withQuestions([Q_SICH, Q_HETMAN]));
    const extra = await analyzed(withQuestions([Q_SICH, Q_HETMAN, q(3, EXCERPT), q(4, EXCERPT)]));
    expect(extra.input).toMatchObject({ totalQuestionItems: 4, requestedPositions: 2, excludedExtraItems: 2, analyzableQuestionCount: 2 });
    expect(extra.metrics.relevance.value).toBe(base.metrics.relevance.value);
    expect(extra.metrics.diversity.value).toBe(base.metrics.diversity.value);
    expect(extra.metrics.format.value).toBeLessThan(1);
  });

  it("normalization_failed run still receives semantic metrics (S1)", async () => {
    const record = await analyzed(withQuestions([Q_SICH], 2, "normalization_failed"));
    expect(record.metrics.relevance.status).toBe("ok");
    expect(record.metrics.diversity).toMatchObject({ status: "not_applicable", reason: "fewer_than_two_analyzable_questions" });
  });

  it("all-OOV questions are valid: relevance 0, diversity 1, zero vectors reported", async () => {
    const record = await analyzed(withQuestions([q(1, "Дракон летить"), q(2, "Єдиноріг біжить")]));
    expect(record.metrics.relevance).toMatchObject({ status: "ok", value: 0 });
    expect(record.metrics.diversity).toMatchObject({ status: "ok", value: 1 });
    expect(record.metrics.relevance.details?.zeroVectorQuestions).toEqual([0, 1]);
    expect(record.metrics.diversity.details?.zeroVectorQuestions).toEqual([0, 1]);
  });

  it.each<[string, AnalyzableRun, string]>([
    ["topic-only run", makeRun({}, null), "no_source_excerpt"],
    ["whitespace excerpt", makeRun({}, "   \n "), "no_source_chunks"],
    ["no analyzable questions", withQuestions([q(1, "  "), q(2, "")]), "no_analyzable_questions"],
  ])("%s → relevance and diversity not_applicable", async (_label, run, reason) => {
    const record = await analyzed(run);
    expect(record.metrics.relevance).toMatchObject({ status: "not_applicable", value: null, reason });
    expect(record.metrics.diversity).toMatchObject({ status: "not_applicable", value: null, reason });
  });
});

describe("S_diversity (tfidf@1)", () => {
  it("identical questions → diversity 0", async () => {
    const record = await analyzed(withQuestions([q(1, "Чим була Запорізька Січ?"), q(2, "Чим була Запорізька Січ?")]));
    expect(record.metrics.diversity.value).toBeCloseTo(0, 12);
    expect(record.metrics.diversity.details).toMatchObject({ pairCount: 1, topPairs: [{ i: 0, j: 1 }] });
  });

  it("1 − mean pairwise sim01; top-3 pairs by raw similarity, raw and clamped kept", async () => {
    const questions = [
      q(1, "Запорізька Січ і козацтво"),
      q(2, "Запорізька Січ"),
      q(3, "Гетьман Хмельницький"),
      q(4, "Переяславська рада 1654"),
    ];
    const div = (await analyzed(withQuestions(questions, 4))).metrics.diversity;
    expect(div.status).toBe("ok");
    expect(div.details!.pairCount).toBe(6);
    expect(div.value).toBeCloseTo(1 - div.details!.meanSimilarity01, 12);
    const top = div.details!.topPairs;
    expect(top).toHaveLength(3);
    expect(top[0]).toMatchObject({ i: 0, j: 1 });
    expect(top[0]!.rawSimilarity).toBeGreaterThan(0);
    for (let k = 1; k < top.length; k++) {
      expect(top[k - 1]!.rawSimilarity).toBeGreaterThanOrEqual(top[k]!.rawSimilarity);
    }
    for (const p of top) {
      expect(p.similarity01).toBe(Math.min(1, Math.max(0, p.rawSimilarity)));
    }
  });

  it("topPairs size follows config.diversity.topPairs", async () => {
    const config = { ...DEFAULT_ANALYSIS_CONFIG, diversity: { topPairs: 1 } };
    const record = await analyzed(withQuestions([Q_SICH, Q_HETMAN, q(3, "Переяславська рада")], 3), config);
    expect(record.metrics.diversity.details?.topPairs).toHaveLength(1);
  });

  it("question indices refer to raw positions when earlier items are not analyzable", async () => {
    const record = await analyzed(withQuestions([q(1, " "), Q_SICH, Q_HETMAN], 3));
    expect(record.metrics.relevance.details?.perQuestion.map((p) => p.questionIndex)).toEqual([1, 2]);
    expect(record.metrics.diversity.details?.topPairs[0]).toMatchObject({ i: 1, j: 2 });
  });
});

describe("aggregateMetrics (D19, D20)", () => {
  const ok = (metric: MetricResult["metric"], value: number): MetricResult => ({
    metric,
    status: "ok",
    value,
    algorithm: { id: metric, version: 1 },
  });

  it("all four ok → equal-weight sum", () => {
    const metrics = {
      format: ok("format", 1),
      relevance: ok("relevance", 0.5),
      diversity: ok("diversity", 0.5),
      distractors: ok("distractors", 0),
    } as QualityAnalysisMetrics;
    expect(aggregateMetrics(metrics, DEFAULT_ANALYSIS_CONFIG.aggregation)).toMatchObject({ status: "ok", value: 0.5, missing: [] });
  });

  it("any missing metric → not_applicable, no renormalization", () => {
    const metrics = {
      format: ok("format", 1),
      relevance: ok("relevance", 1),
      diversity: ok("diversity", 1),
      distractors: { ...ok("distractors", 0), status: "not_implemented", value: null },
    } as QualityAnalysisMetrics;
    expect(aggregateMetrics(metrics, DEFAULT_ANALYSIS_CONFIG.aggregation)).toMatchObject({
      status: "not_applicable",
      value: null,
      missing: ["distractors"],
    });
  });
});

describe("config hash", () => {
  it("is independent of key order", () => {
    const reordered = JSON.parse(
      JSON.stringify(DEFAULT_ANALYSIS_CONFIG, Object.keys(DEFAULT_ANALYSIS_CONFIG).reverse()),
    ) as AnalysisConfig;
    const shuffled: AnalysisConfig = { ...reordered, ...DEFAULT_ANALYSIS_CONFIG };
    expect(canonicalJson(shuffled)).toBe(canonicalJson(DEFAULT_ANALYSIS_CONFIG));
    expect(analysisConfigHash(shuffled)).toBe(analysisConfigHash(DEFAULT_ANALYSIS_CONFIG));
  });

  it.each<[string, Partial<AnalysisConfig>]>([
    ["chunker", { chunker: { ...DEFAULT_ANALYSIS_CONFIG.chunker, targetChars: 800 } }],
    ["representation", { representation: JSON.parse('{"id":"question_text","version":2}') }],
    ["similarity", { similarity: { backend: "tfidf", version: 1, stopwords: "stopwords-uk@2", tokenizer: "unicode-word@1" } }],
    ["similarity backend", { similarity: QWEN3_EMBEDDING_V1_CONFIG }],
    ["topPairs", { diversity: { topPairs: 5 } }],
  ])("changes when %s changes", (_label, change) => {
    expect(analysisConfigHash({ ...DEFAULT_ANALYSIS_CONFIG, ...change })).not.toBe(
      analysisConfigHash(DEFAULT_ANALYSIS_CONFIG),
    );
  });

  it("stored analysis carries the hash of its exact config", async () => {
    const config = { ...DEFAULT_ANALYSIS_CONFIG, chunker: { ...DEFAULT_ANALYSIS_CONFIG.chunker, targetChars: 50 } };
    const record: QualityAnalysisRecord = await analyzed(makeRun(), config);
    expect(record.configHash).toBe(analysisConfigHash(config));
    expect(record.input.chunkCount).toBeGreaterThan(1);
  });
});
