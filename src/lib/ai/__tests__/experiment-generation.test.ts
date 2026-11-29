import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateTestForExperiment, type ExperimentGenerationSpec } from "@/lib/ai/generation-pipeline";
import { requestOllamaCompletion } from "@/lib/ai/ollama-completion";
import { requestOpenAiCompletion } from "@/lib/ai/openai-completion";
import {
  buildGenerationPrompt,
  EXPERIMENT_PROMPT_VARIANTS,
  FEW_SHOT_EXAMPLE,
  outputContractOf,
  promptVariantSha256,
} from "@/lib/ai/prompt-variants";
import { buildTestGenerationUserMessage, TEST_GENERATION_SYSTEM_PROMPT } from "@/lib/ai/test-generation-messages";
import { evaluateFormatChecks } from "@/lib/quality/format/format-checks";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";

const DOC = Array.from({ length: 400 }, (_, i) => `Речення ${i + 1} про Запорозьку Січ.`).join(" ");

const PARAMS: GenerateTestRequest = {
  topic: "Запорозька Січ",
  description: "Акцент на устрої",
  difficulty: "medium",
  questionCount: 5,
  questionTypes: ["single_choice"],
  documentText: DOC,
};

const LIMITS = { excerptMaxChars: 3000, descriptionMaxChars: 6000 };

function sc(n: number) {
  return { id: `q${n}`, type: "single_choice", text: `Питання ${n}?`, options: ["А", "Б", "В"], correctAnswers: ["А"], explanation: "e" };
}
const GOOD = { title: "Т", topic: "Т", description: "О", difficulty: "medium", questionTypes: ["single_choice"], questionCount: 5, questions: [1, 2, 3, 4, 5].map(sc) };

function mockJsonFetch(body: unknown) {
  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status: 200 }));
  vi.stubGlobal("fetch", fn);
  return fn;
}
const sent = (fn: ReturnType<typeof mockJsonFetch>) => JSON.parse(String(fn.mock.calls[0]![1]?.body)) as Record<string, unknown>;

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "k");
  vi.stubEnv("OPENAI_MODEL", "");
  vi.stubEnv("OLLAMA_MODEL", "");
  vi.stubEnv("OLLAMA_BASE_URL", "");
  vi.stubEnv("OLLAMA_NUM_CTX", "");
  vi.stubEnv("AI_PROVIDER", "openai");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("prompt variants basic@1 / structured@1 / few-shot@1", () => {
  it("all three share the test-json@1 contract, system prompt and exact excerpt", () => {
    const prompts = EXPERIMENT_PROMPT_VARIANTS.map((v) => buildGenerationPrompt(PARAMS, { variant: v, limits: LIMITS }));
    for (const p of prompts) {
      expect(p.outputContract).toBe("test-json@1");
      expect(p.systemPrompt).toBe(TEST_GENERATION_SYSTEM_PROMPT);
      expect(p.excerpt?.text).toBe(DOC.slice(0, 3000));
      expect(p.userPrompt).toContain(DOC.slice(0, 3000));
      expect(p.userPrompt).not.toContain(DOC.slice(0, 3001));
      expect(p.limits).toEqual(LIMITS);
      for (const field of ['"questions"', '"options"', '"correctAnswers"', '"explanation"', '"questionCount"']) {
        expect(p.userPrompt).toContain(field);
      }
    }
    expect(prompts.map((p) => `${p.variant.id}@${p.variant.version}`)).toEqual(["basic@1", "structured@1", "few-shot@1"]);
  });

  it("structured@1 is the baseline@1 text; few-shot@1 extends it with a contract-conforming example", () => {
    const structured = buildGenerationPrompt(PARAMS, { variant: "structured@1", limits: LIMITS }).userPrompt;
    expect(structured).toBe(buildTestGenerationUserMessage(PARAMS, { documentExcerptMaxChars: 3000, descriptionMaxChars: 6000 }));
    const fewShot = buildGenerationPrompt(PARAMS, { variant: "few-shot@1", limits: LIMITS }).userPrompt;
    expect(fewShot.startsWith(structured)).toBe(true);
    expect(fewShot).toContain(JSON.stringify(FEW_SHOT_EXAMPLE, null, 2));
    const example = evaluateFormatChecks(JSON.stringify(FEW_SHOT_EXAMPLE), { questionCount: 2, questionTypes: ["single_choice"], difficulty: "easy" }, 2);
    expect(example).toMatchObject({ failedGeneration: false, value: 1 });
  });

  it("basic@1 is shorter and has no detailed rules", () => {
    const basic = buildGenerationPrompt(PARAMS, { variant: "basic@1", limits: LIMITS }).userPrompt;
    const structured = buildGenerationPrompt(PARAMS, { variant: "structured@1", limits: LIMITS }).userPrompt;
    expect(basic.length).toBeLessThan(structured.length);
    expect(basic).toContain("Запорозька Січ");
    expect(basic).toContain("Кількість питань: 5");
    expect(basic).not.toContain("3–5 змістовних варіантів");
  });

  it("variant texts are hashed: stable, distinct, and pinned", () => {
    const hashes = EXPERIMENT_PROMPT_VARIANTS.map((v) => promptVariantSha256(v));
    expect(new Set(hashes).size).toBe(3);
    expect(hashes.every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true);
    expect(promptVariantSha256("structured@1")).toBe(promptVariantSha256("baseline@1"));
    // Зафіксовані тексти: будь-яка зміна вимагає нової версії варіанта (напр. basic@2)
    expect(hashes).toEqual([
      "1db9544e5ac70d0b426427eef440fa80f57d9f6c9462eb2c1fbfe66180f0c034",
      "7575e269eaea0dfa25c5849baa86d5b6ed2ce4b4afe4d66ac4482da959386907",
      "5af41bd1c60461ec454fe6ec10f397f2c104c9deee454b74b53cef7d555f32c1",
    ]);
  });

  it("contract lookup: test-json@1 for generation variants, questions-json@1 for regeneration, null for unknown", () => {
    for (const id of ["baseline", "basic", "structured", "few-shot"]) {
      expect(outputContractOf({ id, version: 1 })).toBe("test-json@1");
    }
    expect(outputContractOf({ id: "regenerate-baseline", version: 1 })).toBe("questions-json@1");
    expect(outputContractOf({ id: "basic", version: 2 })).toBeNull();
  });

  it("app default is unchanged (baseline@1 with provider limits)", () => {
    const p = buildGenerationPrompt(PARAMS);
    expect(p.variant).toEqual({ id: "baseline", version: 1 });
    expect(p.userPrompt).toBe(buildTestGenerationUserMessage(PARAMS));
    expect(() => buildGenerationPrompt(PARAMS, { variant: "magic@1" })).toThrow(/Unknown prompt variant/);
  });
});

describe("provider overrides (experiment generators)", () => {
  const messages = [{ role: "user" as const, content: "x" }];

  it("OpenAI: model, temperature, max_tokens and seed are sent", async () => {
    const fn = mockJsonFetch({ choices: [{ message: { content: "{}" } }] });
    const r = await requestOpenAiCompletion(messages, { model: "gpt-4o-mini-2024-07-18", temperature: 0.7, maxTokens: 2048, seed: 42 });
    expect(sent(fn)).toMatchObject({ model: "gpt-4o-mini-2024-07-18", temperature: 0.7, max_tokens: 2048, seed: 42, response_format: { type: "json_object" } });
    expect(r.config.params).toEqual({ temperature: 0.7, maxTokens: 2048, responseFormat: "json_object", seed: 42 });
  });

  it("OpenAI without override: unchanged request", async () => {
    const fn = mockJsonFetch({ choices: [{ message: { content: "{}" } }] });
    await requestOpenAiCompletion(messages);
    expect(Object.keys(sent(fn))).toEqual(["model", "temperature", "response_format", "messages"]);
  });

  it("Ollama: model, num_ctx, num_predict, seed and think via options", async () => {
    const fn = mockJsonFetch({ model: "qwen3:8b", message: { content: "{}" }, done: true });
    const r = await requestOllamaCompletion(messages, { model: "qwen3:8b", temperature: 0.7, maxTokens: 4096, seed: 42, numCtx: 16384, think: false });
    expect(sent(fn)).toMatchObject({
      model: "qwen3:8b",
      think: false,
      format: "json",
      options: { temperature: 0.7, num_ctx: 16384, num_predict: 4096, seed: 42 },
    });
    expect(r.config.params).toMatchObject({ numCtx: 16384, seed: 42, maxTokens: 4096 });
  });
});

describe("generateTestForExperiment", () => {
  const spec: ExperimentGenerationSpec = {
    info: { id: "exp", configSha256: "c".repeat(64), conditionId: "g|few-shot@1|s", generatorId: "g", promptVariant: "few-shot@1", sourceId: "s", repeatIndex: 2, attempt: 1 },
    provider: "ollama",
    override: { model: "qwen3:8b", temperature: 0.7, maxTokens: 4096, seed: 42, numCtx: 16384 },
    variant: "few-shot@1",
    limits: LIMITS,
    modelDigest: "d".repeat(64),
  };

  it("records an experiment run with the explicit generator, variant and limits", async () => {
    vi.stubEnv("AI_PROVIDER", "openai"); // ігнорується: генератор задано явно
    const fn = mockJsonFetch({ model: "qwen3:8b", message: { content: JSON.stringify(GOOD) }, done: true, done_reason: "stop" });
    const { outcome, record } = await generateTestForExperiment(PARAMS, spec, { filename: "s.txt", extension: "txt", extractor: { id: "utf8", version: "1" } });
    expect(fn.mock.calls[0]![0]).toBe("http://127.0.0.1:11434/api/chat");
    expect(outcome.ok).toBe(true);
    expect(record).toMatchObject({
      origin: "experiment",
      experiment: spec.info,
      outcome: "succeeded",
      llm: { provider: "ollama", requestedModel: "qwen3:8b", resolvedModel: "qwen3:8b", pinned: true, modelDigest: "d".repeat(64), params: { temperature: 0.7, seed: 42, numCtx: 16384 } },
      prompt: { variantId: "few-shot", variantVersion: 1, outputContract: "test-json@1", variantSha256: promptVariantSha256("few-shot@1"), excerptMaxChars: 3000 },
      source: { filename: "s.txt", excerpt: { chars: 3000, truncated: true } },
    });
  });

  it("app runs keep origin app and pinned false", async () => {
    const { generateTestWithCapture } = await import("@/lib/ai/generation-pipeline");
    mockJsonFetch({ choices: [{ message: { content: JSON.stringify(GOOD) } }] });
    const { record } = await generateTestWithCapture(PARAMS);
    expect(record).toMatchObject({ origin: "app", llm: { pinned: false }, prompt: { variantId: "baseline", outputContract: "test-json@1" } });
    expect(record.experiment).toBeUndefined();
  });
});
