import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchGeneratedTestJson } from "@/lib/ai/fetch-generated-test-json";
import { fetchRegeneratedQuestionsJson } from "@/lib/ai/fetch-regenerated-questions-json";
import {
  generateTestWithCapture,
  regenerateQuestionsWithCapture,
} from "@/lib/ai/generation-pipeline";
import {
  normalizeAiJsonToCreatePayload,
  normalizeRegeneratedQuestionsJson,
} from "@/lib/ai/normalize-ai-test";
import {
  fetchOllamaLlmText,
  requestOllamaCompletion,
} from "@/lib/ai/ollama-completion";
import {
  buildTestGenerationUserMessage,
  TEST_GENERATION_SYSTEM_PROMPT,
} from "@/lib/ai/test-generation-messages";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import type { Question } from "@/types/test";

const PARAMS: GenerateTestRequest = {
  topic: "Козацька доба",
  description: "",
  difficulty: "medium",
  questionCount: 2,
  questionTypes: ["single_choice"],
};

function sc(n: number) {
  return {
    id: `q${n}`,
    type: "single_choice",
    text: `Питання ${n}?`,
    options: [`A${n}`, `B${n}`, `C${n}`],
    correctAnswers: [`A${n}`],
    explanation: `Пояснення ${n}`,
  };
}

const GOOD_TEST = {
  title: "Козацька доба",
  topic: "Козацька доба",
  description: "Опис",
  difficulty: "medium",
  questionTypes: ["single_choice"],
  questionCount: 2,
  questions: [sc(1), sc(2)],
};

function ollamaReply(
  content: string | null,
  extra: Record<string, unknown> = {},
) {
  return {
    model: "qwen3:8b",
    created_at: "2026-01-01T00:00:00Z",
    message: { role: "assistant", content },
    done: true,
    done_reason: "stop",
    total_duration: 1_500_000_000,
    prompt_eval_count: 120,
    eval_count: 80,
    ...extra,
  };
}

function mockFetch(
  body: unknown,
  init: { status?: number; raw?: boolean } = {},
) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () =>
      new Response(init.raw ? String(body) : JSON.stringify(body), {
        status: init.status ?? 200,
      }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

function sentBody(fn: ReturnType<typeof mockFetch>) {
  const [, init] = fn.mock.calls[0]!;
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "ollama");
  vi.stubEnv("OLLAMA_BASE_URL", "");
  vi.stubEnv("OLLAMA_MODEL", "");
  vi.stubEnv("OLLAMA_NUM_CTX", "");
  vi.stubEnv("APP_COMMIT", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("requestOllamaCompletion", () => {
  const messages = [
    { role: "system" as const, content: "sys" },
    { role: "user" as const, content: "user" },
  ];

  it("posts to /api/chat with stream false, think false, format json, temperature, default num_ctx; no auth", async () => {
    const fn = mockFetch(ollamaReply("{}"));
    await requestOllamaCompletion(messages);

    const [url, init] = fn.mock.calls[0]!;
    expect(url).toBe("http://127.0.0.1:11434/api/chat");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(sentBody(fn)).toEqual({
      model: "qwen3:8b",
      messages,
      stream: false,
      think: false,
      format: "json",
      options: { temperature: 0.65, num_ctx: 16384 },
    });
  });

  it("honours OLLAMA_BASE_URL, OLLAMA_MODEL and OLLAMA_NUM_CTX; think only for qwen3", async () => {
    vi.stubEnv("OLLAMA_BASE_URL", "http://gpu-box:11434/");
    vi.stubEnv("OLLAMA_MODEL", "llama3.1:8b");
    vi.stubEnv("OLLAMA_NUM_CTX", "32768");
    const fn = mockFetch(ollamaReply("{}", { model: "llama3.1:8b" }));
    const result = await requestOllamaCompletion(messages);

    expect(fn.mock.calls[0]![0]).toBe("http://gpu-box:11434/api/chat");
    const body = sentBody(fn);
    expect(body).not.toHaveProperty("think");
    expect(body.options).toEqual({ temperature: 0.65, num_ctx: 32768 });
    expect(result.config.params).toEqual({
      temperature: 0.65,
      responseFormat: "json",
      numCtx: 32768,
    });
  });

  it("adds num_ctx for any model without dropping temperature, seed or num_predict", async () => {
    vi.stubEnv("OLLAMA_NUM_CTX", "not-a-number");
    const fn = mockFetch(ollamaReply("{}", { model: "gemma3:4b" }));
    await requestOllamaCompletion(messages, { model: "gemma3:4b", temperature: 0.7, maxTokens: 8192, seed: 43 });
    expect(sentBody(fn).options).toEqual({ temperature: 0.7, num_ctx: 16384, num_predict: 8192, seed: 43 });

    // Явний numCtx (раннер експерименту) має пріоритет над OLLAMA_NUM_CTX
    vi.stubEnv("OLLAMA_NUM_CTX", "8192");
    const fn2 = mockFetch(ollamaReply("{}"));
    await requestOllamaCompletion(messages, { numCtx: 16384, think: false });
    expect(sentBody(fn2)).toMatchObject({ think: false, options: { temperature: 0.65, num_ctx: 16384 } });
  });

  it("maps the response to LlmCompletion", async () => {
    const content = '  {"a": 1}\n';
    mockFetch(ollamaReply(content));
    const result = await requestOllamaCompletion(messages);

    expect(result.ok).toBe(true);
    expect(result.config).toMatchObject({
      provider: "ollama",
      baseUrl: "http://127.0.0.1:11434",
      requestedModel: "qwen3:8b",
      params: { temperature: 0.65, responseFormat: "json", think: false },
    });
    expect(result.ok && result.completion).toMatchObject({
      rawText: content,
      resolvedModel: "qwen3:8b",
      finishReason: "stop",
      usage: { promptTokens: 120, completionTokens: 80, totalTokens: 200 },
      httpStatus: 200,
      providerDurationMs: 1500,
    });
    expect(result.ok && result.completion.providerResponseId).toBeUndefined();
  });

  it("omits usage and duration when Ollama does not report them", async () => {
    mockFetch({ model: "qwen3:8b", message: { content: "{}" }, done: true });
    const result = await requestOllamaCompletion(messages);
    expect(result.ok && result.completion.usage).toBeUndefined();
    expect(result.ok && result.completion.providerDurationMs).toBeUndefined();
  });

  it("HTTP error uses Ollama's string `error` field", async () => {
    mockFetch({ error: "model 'qwen3:8b' not found" }, { status: 404 });
    const result = await requestOllamaCompletion(messages);
    expect(result).toMatchObject({ ok: false, kind: "http", httpStatus: 404 });
    expect(!result.ok && (result.error as Error).message).toBe(
      "model 'qwen3:8b' not found",
    );
  });

  it("non-JSON body returns the original SyntaxError", async () => {
    mockFetch("<html>oops</html>", { status: 502, raw: true });
    const result = await requestOllamaCompletion(messages);
    expect(result).toMatchObject({ ok: false, kind: "http", httpStatus: 502 });
    expect(!result.ok && result.error).toBeInstanceOf(SyntaxError);
  });

  it("server not running → network failure with the exact error object", async () => {
    const networkError = new TypeError("fetch failed");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(networkError)),
    );
    const result = await requestOllamaCompletion(messages);
    expect(result).toMatchObject({ ok: false, kind: "network" });
    expect(!result.ok && result.error).toBe(networkError);
  });

  it("fetchOllamaLlmText: empty content → «Порожня відповідь моделі»", async () => {
    mockFetch(ollamaReply("  "));
    await expect(fetchOllamaLlmText(messages)).rejects.toThrow(
      "Порожня відповідь моделі",
    );
  });
});

describe("pipeline with AI_PROVIDER=ollama", () => {
  it("generation: same bundle as the legacy wrapper; record provider ollama", async () => {
    const content = JSON.stringify(GOOD_TEST);
    mockFetch(ollamaReply(content));
    const legacy = normalizeAiJsonToCreatePayload(
      await fetchGeneratedTestJson(PARAMS),
      PARAMS,
    );

    const fn = mockFetch(ollamaReply(content));
    const { outcome, record } = await generateTestWithCapture(PARAMS);

    expect(outcome.ok && outcome.value).toEqual({ test: legacy });
    expect(sentBody(fn).options).toEqual({ temperature: 0.65, num_ctx: 16384 });
    expect(sentBody(fn).messages).toEqual([
      { role: "system", content: TEST_GENERATION_SYSTEM_PROMPT },
      { role: "user", content: buildTestGenerationUserMessage(PARAMS) },
    ]);
    expect(record).toMatchObject({
      outcome: "succeeded",
      llm: {
        provider: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        requestedModel: "qwen3:8b",
        resolvedModel: "qwen3:8b",
        pinned: false,
        params: { temperature: 0.65, responseFormat: "json", think: false, numCtx: 16384 },
      },
      prompt: {
        variantId: "baseline",
        excerptMaxChars: 45_000,
        descriptionMaxChars: 6000,
      },
      response: {
        status: "ok",
        rawText: content,
        finishReason: "stop",
        usage: { promptTokens: 120, completionTokens: 80, totalTokens: 200 },
        providerDurationMs: 1500,
      },
      parse: { status: "strict" },
    });
  });

  it("generation failure: unrecoverable JSON → generation_failed, legacy message", async () => {
    mockFetch(ollamaReply("not json"));
    await expect(fetchGeneratedTestJson(PARAMS)).rejects.toThrow(
      "Модель повернула некоректний JSON",
    );
    mockFetch(ollamaReply("not json"));
    const { outcome, record } = await generateTestWithCapture(PARAMS);
    expect(!outcome.ok && (outcome.error as Error).message).toBe(
      "Модель повернула некоректний JSON",
    );
    expect(record.outcome).toBe("generation_failed");
    expect(record.llm.provider).toBe("ollama");
  });

  it("infrastructure failure: Ollama not running", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("fetch failed"))),
    );
    const { outcome, record } = await generateTestWithCapture(PARAMS);
    expect(!outcome.ok && (outcome.error as Error).message).toBe(
      "fetch failed",
    );
    expect(record).toMatchObject({
      outcome: "infrastructure_failed",
      response: { status: "network_error" },
      llm: { provider: "ollama" },
    });
  });

  it("regeneration: same questions as the legacy wrapper; regenerate record", async () => {
    const input = {
      topic: "Козацька доба",
      description: "",
      difficulty: "medium" as const,
      questionTypes: ["single_choice" as const],
      sortedIndices0: [0],
      allQuestions: [sc(1), sc(2)] as Question[],
    };
    const content = JSON.stringify({ questions: [sc(7)] });

    mockFetch(ollamaReply(content));
    const legacy = normalizeRegeneratedQuestionsJson(
      await fetchRegeneratedQuestionsJson(input),
      1,
      ["single_choice"],
    );

    const fn = mockFetch(ollamaReply(content));
    const { outcome, record } = await regenerateQuestionsWithCapture(input);
    expect(sentBody(fn).options).toEqual({ temperature: 0.65, num_ctx: 16384 });

    expect(outcome.ok && outcome.value).toEqual(legacy);
    expect(record).toMatchObject({
      kind: "regenerate",
      outcome: "succeeded",
      llm: { provider: "ollama", requestedModel: "qwen3:8b" },
      prompt: { variantId: "regenerate-baseline" },
    });
  });
});
