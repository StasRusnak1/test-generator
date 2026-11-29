import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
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
  buildTestGenerationUserMessage,
  computeDocumentPromptMeta,
  TEST_GENERATION_SYSTEM_PROMPT,
} from "@/lib/ai/test-generation-messages";
import { sha256 } from "@/lib/utils/hash";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import type { Question } from "@/types/test";

const PARAMS: GenerateTestRequest = {
  topic: "Козацька доба",
  description: "",
  difficulty: "medium",
  questionCount: 2,
  questionTypes: ["single_choice"],
};

const DOC = Array.from(
  { length: 200 },
  (_, i) => `Речення ${i + 1} про Запорізьку Січ.`,
).join(" ");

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

type MockReply =
  | { kind: "json"; status?: number; statusText?: string; body: unknown }
  | { kind: "text"; status?: number; body: string }
  | { kind: "reject"; error: unknown };

function chat(content: string | null, extra: Record<string, unknown> = {}) {
  return {
    id: "resp_1",
    model: "gpt-4o-mini-2024-07-18",
    choices: [{ message: { content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
    ...extra,
  };
}

function mockFetch(reply: MockReply) {
  const fn = vi.fn(async () => {
    if (reply.kind === "reject") {
      throw reply.error;
    }
    const body = reply.kind === "json" ? JSON.stringify(reply.body) : reply.body;
    return new Response(body, {
      status: reply.status ?? 200,
      statusText: reply.kind === "json" ? reply.statusText : undefined,
    });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

/** Старий шлях маршруту: fetchGeneratedTestJson → normalizeAiJsonToCreatePayload */
async function legacyGenerate(params: GenerateTestRequest) {
  try {
    const raw = await fetchGeneratedTestJson(params);
    const payload = normalizeAiJsonToCreatePayload(raw, params);
    const meta = computeDocumentPromptMeta(params);
    return { ok: true as const, value: meta ? { test: payload, meta } : { test: payload } };
  } catch (error) {
    return { ok: false as const, error };
  }
}

function describeError(error: unknown) {
  return {
    ctor: (error as object)?.constructor?.name,
    message: error instanceof Error ? error.message : String(error),
    issues: error instanceof ZodError ? error.issues : undefined,
  };
}

async function expectSameAsLegacy(params: GenerateTestRequest, reply: MockReply) {
  mockFetch(reply);
  const legacy = await legacyGenerate(params);
  mockFetch(reply);
  const { outcome, record } = await generateTestWithCapture(params);

  expect(outcome.ok).toBe(legacy.ok);
  if (outcome.ok && legacy.ok) {
    expect(outcome.value).toEqual(legacy.value);
  } else if (!outcome.ok && !legacy.ok) {
    expect(describeError(outcome.error)).toEqual(describeError(legacy.error));
  }
  return { outcome, record };
}

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("OPENAI_MODEL", "");
  vi.stubEnv("OPENAI_API_BASE", "");
  vi.stubEnv("APP_COMMIT", "");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("generateTestWithCapture: success", () => {
  it("strict JSON: same bundle as legacy, full record", async () => {
    const content = JSON.stringify(GOOD_TEST);
    const { outcome, record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      body: chat(content),
    });

    expect(outcome.ok).toBe(true);
    expect(record).toMatchObject({
      pipelineVersion: "generation-run@1",
      origin: "app",
      kind: "full",
      outcome: "succeeded",
      request: { mode: "topic", topic: "Козацька доба", questionCount: 2 },
      llm: {
        provider: "openai",
        baseUrl: "https://api.openai.com/v1",
        requestedModel: "gpt-4o-mini",
        resolvedModel: "gpt-4o-mini-2024-07-18",
        pinned: false,
        params: { temperature: 0.65, responseFormat: "json_object" },
      },
      prompt: {
        variantId: "baseline",
        variantVersion: 1,
        excerptMaxChars: 45_000,
        descriptionMaxChars: 6000,
        systemPrompt: TEST_GENERATION_SYSTEM_PROMPT,
        userPrompt: buildTestGenerationUserMessage(PARAMS),
      },
      response: {
        status: "ok",
        httpStatus: 200,
        rawText: content,
        finishReason: "stop",
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
        providerResponseId: "resp_1",
      },
      parse: { status: "strict", recovery: "none", repairs: [], parsedJson: GOOD_TEST },
      normalization: { status: "ok", transformations: [] },
    });
    expect(record.source).toBeUndefined();
    expect(record.appCommit).toBeUndefined();
    expect(record.prompt.messagesSha256).toBe(
      sha256(
        JSON.stringify([
          { role: "system", content: record.prompt.systemPrompt },
          { role: "user", content: record.prompt.userPrompt },
        ]),
      ),
    );
    expect(record.normalization.payload).toEqual(outcome.ok && outcome.value.test);
  });

  it("stores rawText verbatim and records recovery for fenced output", async () => {
    const content = "\n```json\n" + JSON.stringify(GOOD_TEST) + "\n```  ";
    const { record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      body: chat(content),
    });
    expect(record.response.rawText).toBe(content);
    expect(record.parse).toMatchObject({
      status: "recovered",
      recovery: "code_fence",
    });
    expect(record.parse.repairs.map((r) => r.kind)).toEqual([
      "trimmed_whitespace",
      "extracted_code_fence",
    ]);
    expect(record.outcome).toBe("succeeded");
  });

  it("records normalization transformations (extra question truncated)", async () => {
    const content = JSON.stringify({ ...GOOD_TEST, questions: [sc(1), sc(2), sc(3)] });
    const { record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      body: chat(content),
    });
    expect(record.outcome).toBe("succeeded");
    expect(record.normalization.transformations).toContainEqual({
      scope: "test",
      rule: "questions_truncated_to_requested",
      field: "questions.length",
      before: 3,
      after: 2,
    });
    // сирий JSON зберігає всі 3 питання
    expect((record.parse.parsedJson as { questions: unknown[] }).questions).toHaveLength(3);
  });

  it("stores unsafe-key JSON as a string", async () => {
    const content = JSON.stringify({ ...GOOD_TEST, $meta: 1, "a.b": 2 });
    const { record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      body: chat(content),
    });
    expect(record.parse.parsedJson).toBeUndefined();
    expect(record.parse.parsedJsonString).toBe(content);
  });

  it("APP_COMMIT is recorded when set", async () => {
    vi.stubEnv("APP_COMMIT", "abc123");
    mockFetch({ kind: "json", body: chat(JSON.stringify(GOOD_TEST)) });
    const { record } = await generateTestWithCapture(PARAMS);
    expect(record.appCommit).toBe("abc123");
  });
});

describe("generateTestWithCapture: document source", () => {
  it("long document: excerpt is exactly the prompt slice; full text is not stored", async () => {
    const longDoc = Array.from({ length: 8 }, () => DOC).join(" ");
    const params = { ...PARAMS, documentText: `  ${longDoc}  ` };
    const { record } = await expectSameAsLegacy(params, {
      kind: "json",
      body: chat(JSON.stringify(GOOD_TEST)),
    });

    const normalized = longDoc; // documentText.trim()
    const excerptText = normalized.slice(0, 45_000);
    expect(record.request.mode).toBe("document");
    expect(record.source).toEqual({
      extension: null,
      normalizedText: { chars: normalized.length, sha256: sha256(normalized) },
      excerpt: {
        text: excerptText,
        start: 0,
        end: 45_000,
        chars: 45_000,
        sha256: sha256(excerptText),
        truncated: true,
      },
    });
    expect(record.prompt.userPrompt).toContain(`---\n${excerptText}\n---`);
    expect(record.prompt.excerptMaxChars).toBe(45_000);
    expect(JSON.stringify(record).includes(normalized)).toBe(false);

    expect(record.llm).toMatchObject({ provider: "openai", baseUrl: "https://api.openai.com/v1" });
  });

  it("file metadata is recorded when provided", async () => {
    mockFetch({ kind: "json", body: chat(JSON.stringify(GOOD_TEST)) });
    const { record } = await generateTestWithCapture(
      { ...PARAMS, documentText: DOC },
      { filename: "lecture.pdf", extension: "pdf", extractor: { id: "pdf-parse", version: "1.1.4" } },
    );
    expect(record.source).toMatchObject({
      filename: "lecture.pdf",
      extension: "pdf",
      extractor: { id: "pdf-parse", version: "1.1.4" },
      excerpt: { truncated: false, end: DOC.length },
    });
  });
});

describe("generateTestWithCapture: failures behave like legacy", () => {
  it.each([
    ["empty content", chat("")],
    ["null content", chat(null)],
    ["whitespace content", chat("   \n ")],
  ])("%s → generation_failed", async (_label, body) => {
    const { outcome, record } = await expectSameAsLegacy(PARAMS, { kind: "json", body });
    expect(!outcome.ok && (outcome.error as Error).message).toBe("Порожня відповідь моделі");
    expect(record.outcome).toBe("generation_failed");
    expect(record.parse.status).toBe("failed");
    expect(record.normalization.status).toBe("skipped");
  });

  it("unrecoverable JSON → generation_failed", async () => {
    const { outcome, record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      body: chat("Вибачте, не можу."),
    });
    expect(!outcome.ok && (outcome.error as Error).message).toBe(
      "Модель повернула некоректний JSON",
    );
    expect(record.outcome).toBe("generation_failed");
    expect(record.response.rawText).toBe("Вибачте, не можу.");
  });

  it("non-object JSON → generation_failed with the same ZodError as legacy", async () => {
    const { outcome, record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      body: chat("[1, 2]"),
    });
    expect(!outcome.ok && outcome.error).toBeInstanceOf(ZodError);
    expect(record.parse.status).toBe("non_object");
    expect(record.normalization.status).toBe("failed");
    expect(record.outcome).toBe("generation_failed");
  });

  it("schema-valid but rejected by normalizer → normalization_failed", async () => {
    const { outcome, record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      body: chat(JSON.stringify({ ...GOOD_TEST, questions: [sc(1)] })),
    });
    expect(!outcome.ok && (outcome.error as Error).message).toContain(
      "Модель повернула лише 1 питань з 2",
    );
    expect(record.outcome).toBe("normalization_failed");
    expect(record.normalization.errorMessage).toContain("лише 1 питань");
  });

  it("HTTP error → infrastructure_failed with the API message", async () => {
    const { outcome, record } = await expectSameAsLegacy(PARAMS, {
      kind: "json",
      status: 429,
      statusText: "Too Many Requests",
      body: { error: { message: "Rate limit reached" } },
    });
    expect(!outcome.ok && (outcome.error as Error).message).toBe("Rate limit reached");
    expect(record).toMatchObject({
      outcome: "infrastructure_failed",
      response: { status: "http_error", httpStatus: 429, errorMessage: "Rate limit reached" },
      parse: { status: "skipped" },
    });
  });

  it("non-JSON body → the original SyntaxError, infrastructure_failed", async () => {
    const { outcome, record } = await expectSameAsLegacy(PARAMS, {
      kind: "text",
      status: 502,
      body: "<html>Bad Gateway</html>",
    });
    expect(!outcome.ok && outcome.error).toBeInstanceOf(SyntaxError);
    expect(record.response).toMatchObject({ status: "http_error", httpStatus: 502 });
    expect(record.outcome).toBe("infrastructure_failed");
  });

  it("network failure → the exact rejected error object", async () => {
    const networkError = new TypeError("fetch failed");
    mockFetch({ kind: "reject", error: networkError });
    const { outcome, record } = await generateTestWithCapture(PARAMS);
    expect(!outcome.ok && outcome.error).toBe(networkError);
    expect(record.response).toMatchObject({ status: "network_error", errorMessage: "fetch failed" });
    expect(record.outcome).toBe("infrastructure_failed");
  });

  it.each([
    ["openai", "OPENAI_API_KEY", "OPENAI_API_KEY не налаштовано"],
  ])("%s missing key → config_error without calling fetch", async (provider, envKey, message) => {
    vi.stubEnv("AI_PROVIDER", provider);
    vi.stubEnv(envKey, "");
    const fetchFn = mockFetch({ kind: "json", body: chat("{}") });
    const legacy = await legacyGenerate(PARAMS);
    const { outcome, record } = await generateTestWithCapture(PARAMS);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(!legacy.ok && (legacy.error as Error).message).toBe(message);
    expect(!outcome.ok && (outcome.error as Error).message).toBe(message);
    expect(record.response).toEqual({ status: "config_error", errorMessage: message });
    expect(record.outcome).toBe("infrastructure_failed");
  });
});

describe("regenerateQuestionsWithCapture", () => {
  const allQuestions = [sc(1), sc(2)] as Question[];
  const input = {
    topic: "Козацька доба",
    description: "",
    difficulty: "medium" as const,
    questionTypes: ["single_choice" as const],
    sortedIndices0: [1],
    allQuestions,
    documentText: DOC,
  };

  it("same questions as legacy; regenerate record with parent", async () => {
    const reply: MockReply = {
      kind: "json",
      body: chat(JSON.stringify({ questions: [{ ...sc(9), text: " Нове? " }] })),
    };
    mockFetch(reply);
    const legacy = normalizeRegeneratedQuestionsJson(
      await fetchRegeneratedQuestionsJson(input),
      1,
      ["single_choice"],
    );
    mockFetch(reply);
    const { outcome, record } = await regenerateQuestionsWithCapture(
      input,
      "65f000000000000000000001",
    );

    expect(outcome.ok && outcome.value).toEqual(legacy);
    expect(record).toMatchObject({
      kind: "regenerate",
      parentRunId: "65f000000000000000000001",
      outcome: "succeeded",
      request: { mode: "document", questionCount: 1, regenerate: { questionIndices: [1] } },
      prompt: { variantId: "regenerate-baseline", variantVersion: 1 },
      normalization: { status: "ok", payload: { questions: legacy } },
    });
    expect(record.normalization.transformations).toContainEqual(
      expect.objectContaining({ rule: "text_trimmed", questionIndex: 0 }),
    );
  });

  it("count mismatch → normalization_failed with the legacy message", async () => {
    mockFetch({ kind: "json", body: chat(JSON.stringify({ questions: [sc(1), sc(2)] })) });
    const { outcome, record } = await regenerateQuestionsWithCapture(input);
    expect(!outcome.ok && (outcome.error as Error).message).toBe(
      "Модель повернула 2 питань замість 1. Спробуй ще раз.",
    );
    expect(record.outcome).toBe("normalization_failed");
    expect(record.parentRunId).toBeUndefined();
  });
});
