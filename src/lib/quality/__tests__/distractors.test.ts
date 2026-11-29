import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  analyzeRunRecord,
  judgeEvidenceFromDetails,
  type AnalyzableRun,
} from "@/lib/quality/analyze-run";
import { analysisConfigHash, DEFAULT_ANALYSIS_CONFIG } from "@/lib/quality/config";
import {
  normalizeOption,
  structuralCandidate,
} from "@/lib/quality/distractors/distractor-metric";
import {
  createDistractorJudgeClient,
  DistractorJudgeError,
  DISTRACTOR_JUDGE_V1_CONFIG,
} from "@/lib/quality/distractors/judge-client";
import {
  buildJudgeUserMessage,
  DISTRACTOR_JUDGE_PROMPT_SHA256,
  DISTRACTOR_JUDGE_PROMPT_VERSION,
  DISTRACTOR_JUDGE_SYSTEM_PROMPT,
  DISTRACTOR_JUDGE_USER_TEMPLATE,
  parseJudgeOutput,
} from "@/lib/quality/distractors/judge-prompt";
import { chunkExcerpt } from "@/lib/quality/text/chunker";
import type { AnalysisConfig, QualityAnalysisRecord } from "@/lib/quality/types";
import { sha256 } from "@/lib/utils/hash";
import {
  callsTo,
  DEFAULT_TAGS,
  fakeEmbedding,
  JUDGE_DIGEST,
  judgeContent,
  judgeReply,
  mockOllama,
  promptDistractorIndices,
} from "./helpers/ollama-mock";

const EXCERPT =
  "Запорізька Січ була центром українського козацтва. Гетьман Богдан Хмельницький очолив повстання 1648 року. " +
  "Переяславська рада відбулася у 1654 році.";

function sc(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: `q${n}`,
    type: "single_choice",
    text: `Хто очолив повстання ${n}?`,
    options: ["Богдан Хмельницький", "Іван Мазепа", "Петро Сагайдачний"],
    correctAnswers: ["Богдан Хмельницький"],
    explanation: "e",
    ...extra,
  };
}

function makeRun(
  questions: unknown[],
  opts: { excerpt?: string | null; outcome?: AnalyzableRun["outcome"]; resolvedModel?: string; requestedModel?: string; rawText?: string } = {},
): AnalyzableRun {
  const excerpt = opts.excerpt === undefined ? EXCERPT : opts.excerpt;
  return {
    outcome: opts.outcome ?? "succeeded",
    kind: "full",
    request: { mode: excerpt === null ? "topic" : "document", topic: "Т", description: "", difficulty: "medium", questionCount: questions.length, questionTypes: ["single_choice"] },
    response: {
      status: "ok",
      rawText:
        opts.rawText ??
        JSON.stringify({ title: "Т", topic: "Т", description: "О", difficulty: "medium", questionTypes: ["single_choice"], questionCount: questions.length, questions }),
    },
    prompt: { variantId: "baseline", variantVersion: 1, excerptMaxChars: 45_000, descriptionMaxChars: 6000, systemPrompt: "s", userPrompt: "u", messagesSha256: "h" },
    llm: { requestedModel: opts.requestedModel ?? "gpt-4o-mini", ...(opts.resolvedModel ? { resolvedModel: opts.resolvedModel } : {}) },
    ...(excerpt === null
      ? {}
      : { source: { extension: null, normalizedText: { chars: excerpt.length, sha256: "d" }, excerpt: { text: excerpt, start: 0 as const, end: excerpt.length, chars: excerpt.length, sha256: "e", truncated: false } } }),
  };
}

async function analyze(run: AnalyzableRun, options?: Parameters<typeof analyzeRunRecord>[2], config: AnalysisConfig = DEFAULT_ANALYSIS_CONFIG): Promise<QualityAnalysisRecord> {
  const result = await analyzeRunRecord(run, config, options);
  if (result.status !== "analyzed") throw new Error("not analyzed");
  return result.record;
}

/** Незалежне обчислення косинуса для перевірки формул */
function cos(a: string, b: string): number {
  const x = fakeEmbedding(a);
  const y = fakeEmbedding(b);
  const n = (v: number[]) => Math.sqrt(v.reduce((s, t) => s + t * t, 0));
  return x.reduce((s, t, i) => s + t * y[i]!, 0) / (n(x) * n(y));
}
const c01 = (v: number) => Math.min(1, Math.max(0, v));

beforeEach(() => {
  vi.stubEnv("OLLAMA_BASE_URL", "");
  vi.stubEnv("OLLAMA_EMBEDDING_MODEL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("distractor-judge@1 prompt and contract", () => {
  it("is versioned and its SHA-256 is part of the default config", () => {
    expect(DISTRACTOR_JUDGE_PROMPT_VERSION).toBe("distractor-judge@1");
    expect(DISTRACTOR_JUDGE_PROMPT_SHA256).toBe(
      sha256(JSON.stringify({ system: DISTRACTOR_JUDGE_SYSTEM_PROMPT, user: DISTRACTOR_JUDGE_USER_TEMPLATE })),
    );
    expect(DEFAULT_ANALYSIS_CONFIG.distractors.judge).toEqual({
      id: "distractor-judge@1",
      runtime: "ollama",
      endpoint: "/api/chat",
      model: "qwen3:4b-instruct",
      modelDigest: "0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0",
      temperature: 0,
      seed: 0,
      think: false,
      stream: false,
      format: "json",
      promptVersion: "distractor-judge@1",
      promptSha256: DISTRACTOR_JUDGE_PROMPT_SHA256,
    });
    expect(DISTRACTOR_JUDGE_USER_TEMPLATE).toContain("If the source does not provide enough evidence to establish that it is incorrect, return false.");
    expect(DISTRACTOR_JUDGE_USER_TEMPLATE).toContain("Do not use factual correctness when deciding languageOk.");
  });

  it("the committed prompt is frozen (any edit must become distractor-judge@2)", () => {
    expect(DISTRACTOR_JUDGE_PROMPT_SHA256).toBe("1607a5255900209f5603c0c2ebbf4a7057ec785828cc8a641c95c4a8b299700f");
  });

  it("a prompt change changes the configHash", () => {
    const changed = {
      ...DEFAULT_ANALYSIS_CONFIG,
      distractors: { ...DEFAULT_ANALYSIS_CONFIG.distractors, judge: { ...DISTRACTOR_JUDGE_V1_CONFIG, promptSha256: "0".repeat(64) } },
    };
    expect(analysisConfigHash(changed)).not.toBe(analysisConfigHash(DEFAULT_ANALYSIS_CONFIG));
  });

  it("user message carries question, correct option, original distractor indices and the source chunk; no placeholder injection", () => {
    const msg = buildJudgeUserMessage({
      question: "Питання {{sourceChunk}}?",
      correct: { index: 2, text: "Правильна" },
      distractors: [{ index: 0, text: "Перша" }, { index: 3, text: "Четверта" }],
      sourceChunk: "Джерело",
    });
    expect(msg).toContain('"""\nДжерело\n"""');
    expect(msg).toContain("Question:\nПитання {{sourceChunk}}?");
    expect(msg).toContain("Correct option (index 2):\nПравильна");
    expect(msg).toContain("- index 0: Перша\n- index 3: Четверта");
    expect(promptDistractorIndices(msg)).toEqual([0, 3]);
  });

  it("parses a valid response and orders verdicts by the supplied indices", () => {
    const content = JSON.stringify({ distractors: [{ index: 3, validIncorrect: false, languageOk: true }, { index: 0, validIncorrect: true, languageOk: false }] });
    expect(parseJudgeOutput(content, [0, 3])).toEqual({
      valid: true,
      parsed: { distractors: [{ index: 0, validIncorrect: true, languageOk: false }, { index: 3, validIncorrect: false, languageOk: true }] },
      diagnostics: [],
    });
  });

  it.each<[string, string | null, string]>([
    ["empty content", "  ", "empty_content"],
    ["null content", null, "empty_content"],
    ["not JSON", "так, усі правильні", "not_json"],
    ["root array", "[]", "root_not_object"],
    ["extra root key", JSON.stringify({ distractors: [{ index: 0, validIncorrect: true, languageOk: true }, { index: 1, validIncorrect: true, languageOk: true }], reasoning: "..." }), "unexpected_root_keys:reasoning"],
    ["distractors not array", JSON.stringify({ distractors: {} }), "distractors_not_array"],
    ["missing index", JSON.stringify({ distractors: [{ index: 0, validIncorrect: true, languageOk: true }] }), "missing_index:1"],
    ["unknown index", JSON.stringify({ distractors: [{ index: 0, validIncorrect: true, languageOk: true }, { index: 1, validIncorrect: true, languageOk: true }, { index: 7, validIncorrect: true, languageOk: true }] }), "unknown_index:7"],
    ["duplicate index", JSON.stringify({ distractors: [{ index: 0, validIncorrect: true, languageOk: true }, { index: 0, validIncorrect: true, languageOk: true }, { index: 1, validIncorrect: true, languageOk: true }] }), "duplicate_index:0"],
    ["non-boolean field", JSON.stringify({ distractors: [{ index: 0, validIncorrect: "true", languageOk: true }, { index: 1, validIncorrect: true, languageOk: true }] }), "entry_0_validIncorrect_not_boolean"],
    ["extra entry key", JSON.stringify({ distractors: [{ index: 0, validIncorrect: true, languageOk: true, why: "x" }, { index: 1, validIncorrect: true, languageOk: true }] }), "entry_0_unexpected_keys:why"],
  ])("rejects %s", (_label, content, diagnostic) => {
    const r = parseJudgeOutput(content, [0, 1]);
    expect(r.valid).toBe(false);
    expect(r.diagnostics).toContain(diagnostic);
  });
});

describe("eligibility (§6.4.1)", () => {
  it.each<[string, unknown, string]>([
    ["non-object", "питання", "not_single_choice"],
    ["multiple_choice", sc(1, { type: "multiple_choice" }), "not_single_choice"],
    ["blank text", sc(1, { text: "  " }), "no_question_text"],
    ["two correct answers", sc(1, { correctAnswers: ["Богдан Хмельницький", "Іван Мазепа"] }), "invalid_correct_answer"],
    ["answer with trailing space (F18 exact)", sc(1, { correctAnswers: ["Богдан Хмельницький "] }), "invalid_correct_answer"],
    ["answer not among options", sc(1, { correctAnswers: ["Тарас Шевченко"] }), "invalid_correct_answer"],
    ["non-string option", sc(1, { options: ["Богдан Хмельницький", 2, "Іван Мазепа"] }), "invalid_correct_answer"],
    ["one distractor", sc(1, { options: ["Богдан Хмельницький", "Іван Мазепа"] }), "fewer_than_two_distractors"],
    ["blank + normalized duplicate of correct", sc(1, { options: ["Богдан Хмельницький", "  ", " Богдан   Хмельницький", "Іван Мазепа"] }), "fewer_than_two_distractors"],
  ])("%s → %s", (_label, item, reason) => {
    expect(structuralCandidate(item, 4)).toEqual({ questionIndex: 4, reason });
  });

  it("keeps original option indices and normalizes texts for analysis only", () => {
    const item = sc(1, { options: [" Іван  Мазепа ", "Богдан Хмельницький", "Петро\nСагайдачний"] });
    expect(structuralCandidate(item, 0)).toEqual({
      questionIndex: 0,
      question: "Хто очолив повстання 1?",
      correct: { index: 1, text: "Богдан Хмельницький" },
      distractors: [{ index: 0, text: "Іван Мазепа" }, { index: 2, text: "Петро Сагайдачний" }],
    });
    expect(item.options[0]).toBe(" Іван  Мазепа ");
    expect(normalizeOption("  a \t b ")).toBe("a b");
  });
});

describe("S_distractors computation", () => {
  it("component formulas, judge booleans and test-level mean over analyzable questions", async () => {
    const fn = mockOllama({
      chat: (prompt) => judgeReply(prompt, (index) => ({ validIncorrect: index !== 1, languageOk: true })),
    });
    const q0 = sc(1, { text: "Хто очолив повстання 1648 року?" });
    const q1 = sc(2, { type: "true_false", options: ["true", "false"], correctAnswers: ["true"] });
    const q2 = sc(3, { text: "Де був центр козацтва?", options: ["Запорізька Січ", "Київ", "Львів"], correctAnswers: ["Запорізька Січ"] });
    const record = await analyze(makeRun([q0, q1, q2], { resolvedModel: "gpt-4o-mini-2024" }));
    const metric = record.metrics.distractors;
    const d = metric.details!;

    expect(metric.status).toBe("ok");
    expect(d).toMatchObject({
      eligibleQuestionCount: 2,
      analyzedQuestionCount: 2,
      notAnalyzable: [{ questionIndex: 1, reason: "not_single_choice" }],
      judgeInvalidQuestions: [],
      judgeMatchesGeneratorModel: false,
      generatorModel: "gpt-4o-mini-2024",
      embeddingRuntime: { modelDigest: "ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d" },
      judgeRuntime: { judgeModelDigest: JUDGE_DIGEST },
    });

    // Перевірка формул для першого питання незалежним обчисленням
    const chunks = chunkExcerpt(EXCERPT);
    const p0 = d.perQuestion[0]!;
    const question = "Хто очолив повстання 1648 року?";
    const bestIdx = chunks.map((c) => c01(cos(question, c.text))).reduce((b, s, i, a) => (s > a[b]! ? i : b), 0);
    expect(p0.bestChunk.index).toBe(bestIdx);
    expect(p0.correctOptionIndex).toBe(0);
    expect(p0.distractorOptionIndices).toEqual([1, 2]);
    const texts = ["Іван Мазепа", "Петро Сагайдачний"];
    texts.forEach((t, k) => {
      const plaus = 0.5 * c01(cos(t, question)) + 0.5 * c01(cos(t, chunks[bestIdx]!.text));
      expect(p0.distractors[k]!.plausibility).toBeCloseTo(plaus, 12);
      expect(p0.distractors[k]!.simQuestion.raw).toBeCloseTo(cos(t, question), 12);
    });
    expect(p0.pairs).toHaveLength(1);
    expect(p0.pairs[0]).toMatchObject({ i: 1, j: 2 });
    expect(p0.pairs[0]!.raw).toBeCloseTo(cos(texts[0]!, texts[1]!), 12);
    expect(p0.components!.plausibility).toBeCloseTo((p0.distractors[0]!.plausibility + p0.distractors[1]!.plausibility) / 2, 12);
    expect(p0.components!.distinctness).toBeCloseTo(1 - c01(cos(texts[0]!, texts[1]!)), 12);
    expect(p0.components!.incorrectness).toBe(0.5); // index 1 → validIncorrect false
    expect(p0.components!.language).toBe(1);
    expect(p0.distractors[0]).toMatchObject({ index: 1, validIncorrect: false, languageOk: true });
    const c = p0.components!;
    expect(p0.score).toBeCloseTo(0.25 * (c.plausibility + c.incorrectness + c.distinctness + c.language), 12);
    expect(p0.judge).toMatchObject({ valid: true, reused: false, doneReason: "stop", usage: { promptTokens: 300, completionTokens: 40 } });
    expect(p0.judge.requestSha256).toMatch(/^[0-9a-f]{64}$/);

    // Тестове значення — середнє лише за проаналізованими питаннями (пропущене не дає 0)
    expect(metric.value).toBeCloseTo((p0.score! + d.perQuestion[1]!.score!) / 2, 12);

    // Один запит судді на питання з фіксованими налаштуваннями
    const chats = callsTo(fn, "/api/chat");
    expect(chats).toHaveLength(2);
    expect(chats[0]!.body).toMatchObject({
      model: "qwen3:4b-instruct",
      stream: false,
      think: false,
      format: "json",
      options: { temperature: 0, seed: 0 },
    });
    const userPrompt = (chats[0]!.body!.messages as { content: string }[])[1]!.content;
    expect(userPrompt).toContain(chunks[bestIdx]!.text);
    expect(userPrompt).toContain("Correct option (index 0):\nБогдан Хмельницький");
  });

  it("successful Q(T) uses all four metrics with equal weights", async () => {
    mockOllama();
    const record = await analyze(makeRun([sc(1), sc(2, { text: "Хто очолив Січ?" })]));
    const m = record.metrics;
    expect(record.aggregate).toMatchObject({ status: "ok", missing: [] });
    expect(record.aggregate.value).toBeCloseTo(0.25 * (m.format.value! + m.relevance.value! + m.diversity.value! + m.distractors.value!), 12);
  });

  it("only the first N positions are considered (D27)", async () => {
    mockOllama();
    const run = makeRun([sc(1), sc(2), sc(3)]);
    run.request = { ...run.request, questionCount: 2 };
    const d = (await analyze(run)).metrics.distractors.details!;
    expect(d.perQuestion.map((q) => q.questionIndex)).toEqual([0, 1]);
  });

  it("generation_failed → not_applicable", async () => {
    mockOllama();
    const record = await analyze(makeRun([], { outcome: "generation_failed", rawText: "не JSON" }));
    expect(record.metrics.distractors).toMatchObject({ status: "not_applicable", reason: "generation_failed" });
  });

  it("no analyzable questions → not_applicable; Q(T) not_applicable", async () => {
    mockOllama();
    const record = await analyze(makeRun([sc(1, { correctAnswers: ["X"] }), sc(2, { options: ["Богдан Хмельницький", "Іван Мазепа"] })]));
    expect(record.metrics.distractors).toMatchObject({
      status: "not_applicable",
      reason: "no_analyzable_questions",
      details: { notAnalyzable: [{ questionIndex: 0, reason: "invalid_correct_answer" }, { questionIndex: 1, reason: "fewer_than_two_distractors" }] },
    });
    expect(record.aggregate).toMatchObject({ status: "not_applicable", missing: ["distractors"] });
  });

  it("no source chunks → questions not_analyzable without any Ollama call", async () => {
    const fn = mockOllama();
    const record = await analyze(makeRun([sc(1), sc(2)], { excerpt: null }));
    expect(record.metrics.distractors).toMatchObject({
      status: "not_applicable",
      details: { notAnalyzable: [{ questionIndex: 0, reason: "no_source_chunks" }, { questionIndex: 1, reason: "no_source_chunks" }] },
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it("all-zero source similarity → no_best_source_chunk", async () => {
    const unit = (sign: number, k: number) => {
      const v = new Array<number>(1024).fill(0);
      v[k] = sign;
      return v;
    };
    // чанк і перше питання протилежні (cos = −1 → sim01 = 0); друге питання збігається з чанком
    mockOllama({
      embed: (input) => ({
        body: JSON.stringify({
          embeddings: input.map((t) => (t.startsWith("Хто очолив повстання 1") ? unit(-1, 0) : t === EXCERPT ? unit(1, 0) : t.startsWith("Хто") ? unit(1, 0) : unit(1, 1 + (t.length % 100)))),
        }),
      }),
    });
    const d = (await analyze(makeRun([sc(1), sc(2, { text: "Хто 2?" })]))).metrics.distractors.details!;
    expect(d.notAnalyzable).toEqual([{ questionIndex: 0, reason: "no_best_source_chunk" }]);
    expect(d.perQuestion.map((q) => q.questionIndex)).toEqual([1]);
  });
});

describe("judge output and infrastructure failures", () => {
  it("malformed judge output → error status, raw preserved, analysis still produced, Q(T) not_applicable", async () => {
    let call = 0;
    mockOllama({ chat: (prompt) => (call++ === 0 ? judgeContent('{"distractors": "oops"}') : judgeReply(prompt)) });
    const record = await analyze(makeRun([sc(1), sc(2)]));
    const metric = record.metrics.distractors;
    expect(metric).toMatchObject({ status: "error", value: null, reason: "judge_invalid_output" });
    expect(metric.details!.judgeInvalidQuestions).toEqual([0]);
    const bad = metric.details!.perQuestion[0]!;
    expect(bad).toMatchObject({ status: "judge_invalid_output", components: null, score: null });
    expect(bad.judge).toMatchObject({ rawResponse: '{"distractors": "oops"}', valid: false, diagnostics: ["distractors_not_array"] });
    expect(bad.distractors.every((x) => x.validIncorrect === null)).toBe(true);
    expect(metric.details!.perQuestion[1]!.status).toBe("analyzed");
    expect(metric.details!.analyzedQuestionCount).toBe(1);
    expect(record.aggregate).toMatchObject({ status: "not_applicable", value: null, missing: ["distractors"] });
  });

  it.each<[string, Parameters<typeof mockOllama>[0], string]>([
    ["HTTP error", { chat: () => ({ status: 500, body: JSON.stringify({ error: "boom" }) }) }, "http"],
    ["non-JSON envelope", { chat: () => ({ body: "<html>" }) }, "malformed_response"],
    ["digest mismatch", { tags: [DEFAULT_TAGS[0]!, { ...DEFAULT_TAGS[1]!, digest: "f".repeat(64) }] }, "model_revision"],
    ["judge model not listed", { tags: [DEFAULT_TAGS[0]!] }, "model_revision"],
  ])("%s → analysis fails explicitly", async (_label, options, code) => {
    const fn = mockOllama(options);
    const error = await analyzeRunRecord(makeRun([sc(1), sc(2)]), DEFAULT_ANALYSIS_CONFIG).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DistractorJudgeError);
    expect((error as DistractorJudgeError).code).toBe(code);
    if (code === "model_revision") {
      expect(callsTo(fn, "/api/chat")).toHaveLength(0);
    }
  });

  it("network failure of the judge", async () => {
    mockOllama();
    const mocked = vi.mocked(fetch);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.endsWith("/api/chat") ? Promise.reject(new TypeError("fetch failed")) : mocked(url, init))));
    await expect(analyzeRunRecord(makeRun([sc(1), sc(2)]), DEFAULT_ANALYSIS_CONFIG)).rejects.toMatchObject({ name: "DistractorJudgeError", code: "network" });
  });

  it("a config whose prompt SHA-256 differs from the committed prompt is rejected", async () => {
    mockOllama();
    const client = createDistractorJudgeClient({ ...DISTRACTOR_JUDGE_V1_CONFIG, promptSha256: "0".repeat(64) });
    await expect(client.verify()).rejects.toMatchObject({ code: "config" });
  });
});

describe("self-evaluation flag", () => {
  it.each<[string, { resolvedModel?: string; requestedModel?: string }, boolean]>([
    ["resolved model equals judge (case-insensitive)", { resolvedModel: "QWEN3:4b-Instruct" }, true],
    ["fallback to requested model", { requestedModel: "qwen3:4b-instruct" }, true],
    ["different generator", { resolvedModel: "qwen3:8b", requestedModel: "qwen3:4b-instruct" }, false],
  ])("%s", async (_label, models, expected) => {
    mockOllama();
    const d = (await analyze(makeRun([sc(1), sc(2)], models))).metrics.distractors.details!;
    expect(d.judgeMatchesGeneratorModel).toBe(expected);
  });
});

describe("immutable judge evidence (§6.4.6)", () => {
  it("reuses stored raw response and booleans without calling the judge", async () => {
    mockOllama({ chat: (prompt) => judgeReply(prompt, (i) => ({ validIncorrect: i === 2, languageOk: i !== 2 })) });
    const first = await analyze(makeRun([sc(1), sc(2)]));

    const fn = mockOllama({ chat: () => ({ status: 500, body: "{}" }) }); // суддя недоступний — не має викликатися
    const stored = judgeEvidenceFromDetails(first.metrics.distractors.details);
    const second = await analyze(makeRun([sc(1), sc(2)]), { storedJudgeEvidence: stored });

    expect(callsTo(fn, "/api/chat")).toHaveLength(0);
    const a = first.metrics.distractors.details!.perQuestion;
    const b = second.metrics.distractors.details!.perQuestion;
    expect(b.map((q) => q.judge.reused)).toEqual([true, true]);
    expect(b.map((q) => q.judge.rawResponse)).toEqual(a.map((q) => q.judge.rawResponse));
    expect(b.map((q) => q.components)).toEqual(a.map((q) => q.components));
    expect(second.metrics.distractors.value).toBe(first.metrics.distractors.value);
    expect(second.metrics.distractors.details!.judgeRuntime).toEqual(first.metrics.distractors.details!.judgeRuntime);
  });

  it("stored invalid judge output is also reused (stays error)", async () => {
    mockOllama({ chat: () => judgeContent("не JSON") });
    const first = await analyze(makeRun([sc(1), sc(2)]));
    const fn = mockOllama();
    const second = await analyze(makeRun([sc(1), sc(2)]), { storedJudgeEvidence: judgeEvidenceFromDetails(first.metrics.distractors.details) });
    expect(callsTo(fn, "/api/chat")).toHaveLength(0);
    expect(second.metrics.distractors).toMatchObject({ status: "error", reason: "judge_invalid_output" });
  });

  it("stored evidence for a different request under the same configHash fails instead of being replaced", async () => {
    mockOllama();
    const first = await analyze(makeRun([sc(1), sc(2)]));
    const stored = judgeEvidenceFromDetails(first.metrics.distractors.details)!;
    const tampered = new Map([...stored.byQuestion].map(([k, v]) => [k, { ...v, requestSha256: "0".repeat(64) }]));
    await expect(analyzeRunRecord(makeRun([sc(1), sc(2)]), DEFAULT_ANALYSIS_CONFIG, { storedJudgeEvidence: { byQuestion: tampered } })).rejects.toThrow(
      /different request under the same configHash/,
    );
  });

  it("judgeEvidenceFromDetails returns undefined without stored judged questions", () => {
    expect(judgeEvidenceFromDetails(undefined)).toBeUndefined();
  });
});
