import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeRunRecord, type AnalyzableRun } from "@/lib/quality/analyze-run";
import { DEFAULT_ANALYSIS_CONFIG } from "@/lib/quality/config";
import {
  createQwen3EmbeddingBackend,
  EMBED_BATCH_SIZE,
  EmbeddingBackendError,
  QWEN3_EMBEDDING_V1_CONFIG,
  validateAndNormalize,
} from "@/lib/quality/similarity/qwen3-embedding";
import { crossSimilarity } from "@/lib/quality/similarity/similarity";
import type { AnalysisConfig } from "@/lib/quality/types";
import { DEFAULT_TAGS, judgeReply } from "./helpers/ollama-mock";

const DIM = 1024;
const DIGEST = "ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d";

/** Детермінований «мішок слів» розмірності 1024 (ненормалізований) */
function fakeEmbedding(text: string): number[] {
  const v = new Array<number>(DIM).fill(0);
  for (const word of text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    let h = 0;
    for (const ch of word) {
      h = (h * 31 + ch.codePointAt(0)!) % DIM;
    }
    v[h]! += 1;
  }
  v[DIM - 1]! += 0.5; // жоден вектор не нульовий
  return v;
}

type EmbedHandler = (input: string[]) => { status?: number; body: string };

const ok = (input: string[]) => ({
  body: JSON.stringify({ model: "qwen3-embedding:0.6b", embeddings: input.map(fakeEmbedding) }),
});

function mockOllama(
  embed: EmbedHandler = ok,
  tags: (() => { status?: number; body: string }) | "reject" = () => ({
    body: JSON.stringify({
      models: [
        {
          name: "qwen3-embedding:0.6b",
          model: "qwen3-embedding:0.6b",
          digest: DIGEST,
          details: { format: "gguf", family: "qwen3", parameter_size: "595.78M", quantization_level: "Q8_0" },
        },
        DEFAULT_TAGS[1],
      ],
    }),
  }),
) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url, init) => {
    if (url.endsWith("/api/chat")) {
      // distractor-judge@1 (S_distractors) — валідна відповідь
      const chat = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      return new Response(judgeReply(chat.messages[1]!.content).body, { status: 200 });
    }
    if (url.endsWith("/api/tags")) {
      if (tags === "reject") {
        throw new TypeError("fetch failed");
      }
      const r = tags();
      return new Response(r.body, { status: r.status ?? 200 });
    }
    const body = JSON.parse(String(init?.body)) as { input: string[] };
    const r = embed(body.input);
    return new Response(r.body, { status: r.status ?? 200 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function embedCalls(fn: ReturnType<typeof mockOllama>) {
  return fn.mock.calls
    .filter(([url]) => url.endsWith("/api/embed"))
    .map(([url, init]) => ({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown>, init }));
}

beforeEach(() => {
  vi.stubEnv("OLLAMA_BASE_URL", "");
  vi.stubEnv("OLLAMA_EMBEDDING_MODEL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("qwen3-embedding@1 configuration", () => {
  it("is the frozen backend", () => {
    expect(createQwen3EmbeddingBackend().describe()).toEqual({
      backend: "embedding",
      version: 1,
      id: "qwen3-embedding@1",
      runtime: "ollama",
      endpoint: "/api/embed",
      model: "qwen3-embedding:0.6b",
      modelDigest: "ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d",
      dimension: 1024,
      instruction: null,
      normalization: "l2",
      truncate: false,
    });
  });

  it("tfidf@1 stays the default semantic backend", () => {
    expect(DEFAULT_ANALYSIS_CONFIG.similarity.backend).toBe("tfidf");
  });
});

describe("requests", () => {
  it("POST /api/embed with model, raw input texts (no instruction) and truncate: false", async () => {
    const fn = mockOllama();
    await createQwen3EmbeddingBackend().prepare(["Перший чанк.", "Другий чанк."]);
    const [call] = embedCalls(fn);
    expect(call!.url).toBe("http://127.0.0.1:11434/api/embed");
    expect(call!.init?.method).toBe("POST");
    expect(call!.body).toEqual({
      model: "qwen3-embedding:0.6b",
      input: ["Перший чанк.", "Другий чанк."],
      truncate: false,
    });
  });

  it("honours OLLAMA_BASE_URL", async () => {
    vi.stubEnv("OLLAMA_BASE_URL", "http://gpu-box:11434/");
    const fn = mockOllama();
    await createQwen3EmbeddingBackend().prepare(["текст"]);
    expect(embedCalls(fn)[0]!.url).toBe("http://gpu-box:11434/api/embed");
  });

  it("batches, preserves order, embeds duplicates once and caches", async () => {
    const fn = mockOllama();
    const texts = Array.from({ length: 70 }, (_, i) => `текст номер ${i}`);
    const space = await createQwen3EmbeddingBackend().prepare([...texts, texts[0]!]);
    expect(embedCalls(fn).map((c) => (c.body.input as string[]).length)).toEqual([
      EMBED_BATCH_SIZE, EMBED_BATCH_SIZE, 70 - 2 * EMBED_BATCH_SIZE,
    ]);

    const vectors = await space.vectorize([texts[5]!, texts[64]!, texts[5]!]);
    expect(embedCalls(fn)).toHaveLength(3); // усе з кешу
    expect(Array.from(vectors[0]!)).toEqual(Array.from(validateAndNormalize(fakeEmbedding(texts[5]!), DIM, 0)));
    expect(Array.from(vectors[1]!)).toEqual(Array.from(validateAndNormalize(fakeEmbedding(texts[64]!), DIM, 0)));
    expect(vectors[2]).toBe(vectors[0]);
  });
});

describe("normalization and cosine", () => {
  it("explicitly L2-normalizes returned vectors", () => {
    const raw = new Array<number>(DIM).fill(0);
    raw[0] = 3;
    raw[1] = 4;
    const v = validateAndNormalize(raw, DIM, 0);
    expect(v[0]).toBeCloseTo(0.6, 12);
    expect(v[1]).toBeCloseTo(0.8, 12);
  });

  it("cosine of normalized vectors; negative raw cosine is clamped to 0 but kept raw", async () => {
    const e = (sign: number) => {
      const v = new Array<number>(DIM).fill(0);
      v[0] = 2 * sign;
      return v;
    };
    mockOllama((input) => ({
      body: JSON.stringify({ embeddings: input.map((t) => (t === "мінус" ? e(-1) : e(1))) }),
    }));
    const space = await createQwen3EmbeddingBackend().prepare(["плюс"]);
    const result = await crossSimilarity(space, ["плюс", "мінус"], ["плюс"]);
    expect(result.matrix[0]![0]!.rawSimilarity).toBeCloseTo(1, 12);
    expect(result.matrix[1]![0]).toEqual({ rawSimilarity: -1, similarity01: 0 });
    expect(result.zeroQueries).toEqual([]);
  });
});

describe("explicit failures", () => {
  const vec = (n: number, fill = 0.1) => new Array<number>(n).fill(fill);

  it.each<[string, EmbedHandler, string]>([
    ["HTTP/provider error", () => ({ status: 404, body: JSON.stringify({ error: 'model "qwen3-embedding:0.6b" not found' }) }), "http"],
    ["HTTP error with non-JSON body", () => ({ status: 502, body: "<html>bad gateway</html>" }), "http"],
    ["success status with non-JSON body", () => ({ body: "not json" }), "malformed_response"],
    ["missing embeddings", () => ({ body: JSON.stringify({ model: "x" }) }), "malformed_response"],
    ["embedding not an array", (input) => ({ body: JSON.stringify({ embeddings: input.map(() => "v") }) }), "malformed_response"],
    ["wrong vector count", () => ({ body: JSON.stringify({ embeddings: [vec(DIM)] }) }), "vector_count"],
    ["unexpected dimension", (input) => ({ body: JSON.stringify({ embeddings: input.map(() => vec(768)) }) }), "dimension"],
    ["non-numeric value", (input) => ({ body: JSON.stringify({ embeddings: input.map(() => [...vec(DIM - 1), "x"]) }) }), "non_finite"],
    ["infinite value", (input) => ({ body: `{"embeddings":[${input.map(() => `[${vec(DIM - 1).join(",")},1e400]`).join(",")}]}` }), "non_finite"],
    ["zero-length vector", (input) => ({ body: JSON.stringify({ embeddings: input.map(() => vec(DIM, 0)) }) }), "zero_vector"],
  ])("%s → EmbeddingBackendError(%s)", async (_label, handler, code) => {
    mockOllama(handler);
    const error = await createQwen3EmbeddingBackend().prepare(["а", "б"]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmbeddingBackendError);
    expect((error as EmbeddingBackendError).code).toBe(code);
  });

  it("network failure of /api/embed (digest verified)", async () => {
    const original = new TypeError("fetch failed");
    mockOllama();
    const verified = vi.mocked(fetch);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) =>
        url.endsWith("/api/embed") ? Promise.reject(original) : verified(url, init),
      ),
    );
    const error = await createQwen3EmbeddingBackend().prepare(["а"]).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "EmbeddingBackendError", code: "network", original });
  });

  it("OLLAMA_EMBEDDING_MODEL must match the frozen model; nothing is requested", async () => {
    vi.stubEnv("OLLAMA_EMBEDDING_MODEL", "nomic-embed-text");
    const fn = mockOllama();
    const error = await createQwen3EmbeddingBackend().prepare(["а"]).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "config" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("matching OLLAMA_EMBEDDING_MODEL is accepted", async () => {
    vi.stubEnv("OLLAMA_EMBEDDING_MODEL", "qwen3-embedding:0.6b");
    mockOllama();
    await expect(createQwen3EmbeddingBackend().prepare(["а"])).resolves.toBeDefined();
  });
});

describe("runtime metadata", () => {
  it("records digest and model details from /api/tags, plus base URL and resolved model", async () => {
    mockOllama();
    const space = await createQwen3EmbeddingBackend().prepare(["а"]);
    expect(space.metadata).toEqual({
      baseUrl: "http://127.0.0.1:11434",
      modelDigest: DIGEST,
      model_format: "gguf",
      model_family: "qwen3",
      model_parameter_size: "595.78M",
      model_quantization_level: "Q8_0",
      resolvedModel: "qwen3-embedding:0.6b",
    });
  });

  const listed = (digest: string | undefined) => () => ({
    body: JSON.stringify({ models: [{ name: "qwen3-embedding:0.6b", model: "qwen3-embedding:0.6b", ...(digest === undefined ? {} : { digest }) }] }),
  });

  it("accepts the frozen digest reported with a sha256: prefix", async () => {
    mockOllama(ok, listed(`sha256:${DIGEST}`));
    const space = await createQwen3EmbeddingBackend().prepare(["а"]);
    expect(space.metadata).toMatchObject({ modelDigest: DIGEST });
  });

  it.each<[string, Parameters<typeof mockOllama>[1]]>([
    ["different digest (another model revision)", listed("f".repeat(64))],
    ["digest missing", listed(undefined)],
    ["model not listed", () => ({ body: JSON.stringify({ models: [{ name: "other:latest", digest: DIGEST }] }) })],
    ["tags HTTP error", () => ({ status: 500, body: "{}" })],
    ["tags network error", "reject"],
  ])("%s → explicit model_revision failure before any embedding request", async (_label, tags) => {
    const fn = mockOllama(ok, tags);
    const error = await createQwen3EmbeddingBackend().prepare(["а"]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmbeddingBackendError);
    expect((error as EmbeddingBackendError).code).toBe("model_revision");
    expect(embedCalls(fn)).toHaveLength(0);
  });
});

describe("analysis with similarity = qwen3-embedding@1", () => {
  const EXCERPT = "Запорізька Січ була центром козацтва. Гетьман Хмельницький очолив повстання.";
  const EMBED_CONFIG: AnalysisConfig = { ...DEFAULT_ANALYSIS_CONFIG, similarity: QWEN3_EMBEDDING_V1_CONFIG };

  function run(questions: string[], excerpt: string | null = EXCERPT): AnalyzableRun {
    return {
      outcome: "succeeded",
      kind: "full",
      request: { mode: "document", topic: "Т", description: "", difficulty: "medium", questionCount: questions.length, questionTypes: ["single_choice"] },
      response: {
        status: "ok",
        rawText: JSON.stringify({
          title: "Т", topic: "Т", description: "О", difficulty: "medium", questionTypes: ["single_choice"],
          questionCount: questions.length,
          questions: questions.map((text, i) => ({ id: `q${i}`, type: "single_choice", text, options: ["A", "B", "C"], correctAnswers: ["A"], explanation: "e" })),
        }),
      },
      prompt: { variantId: "baseline", variantVersion: 1, excerptMaxChars: 45_000, descriptionMaxChars: 6000, systemPrompt: "s", userPrompt: "u", messagesSha256: "h" },
      ...(excerpt === null
        ? {}
        : { source: { extension: null, normalizedText: { chars: excerpt.length, sha256: "d" }, excerpt: { text: excerpt, start: 0 as const, end: excerpt.length, chars: excerpt.length, sha256: "e", truncated: false } } }),
    };
  }

  it("computes relevance and diversity with unchanged formulas and persists backend metadata", async () => {
    mockOllama();
    const result = await analyzeRunRecord(run(["Чим була Запорізька Січ?", "Хто очолив повстання?"]), EMBED_CONFIG);
    expect(result.status).toBe("analyzed");
    if (result.status !== "analyzed") return;
    const { relevance, diversity } = result.record.metrics;

    expect(result.record.config.similarity).toEqual(QWEN3_EMBEDDING_V1_CONFIG);
    expect(relevance).toMatchObject({ status: "ok", details: { similarity: QWEN3_EMBEDDING_V1_CONFIG, runtime: { modelDigest: DIGEST } } });
    expect(diversity).toMatchObject({ status: "ok", details: { similarity: { id: "qwen3-embedding@1" }, runtime: { modelDigest: DIGEST } } });
    const per = relevance.details!.perQuestion;
    expect(relevance.value).toBeCloseTo((per[0]!.similarity01 + per[1]!.similarity01) / 2, 12);
    expect(diversity.value).toBeCloseTo(1 - diversity.details!.meanSimilarity01, 12);
    expect(relevance.details!.zeroVectorQuestions).toEqual([]);
  });

  it("backend errors fail the analysis explicitly", async () => {
    mockOllama(() => ({ status: 500, body: JSON.stringify({ error: "boom" }) }));
    await expect(analyzeRunRecord(run(["Питання?", "Інше?"]), EMBED_CONFIG)).rejects.toBeInstanceOf(EmbeddingBackendError);
  });

  it("no source chunks → not_applicable without calling Ollama", async () => {
    const fn = mockOllama();
    const result = await analyzeRunRecord(run(["Питання?", "Інше?"], null), EMBED_CONFIG);
    expect(result.status === "analyzed" && result.record.metrics.relevance.status).toBe("not_applicable");
    expect(fn).not.toHaveBeenCalled();
  });
});
