/**
 * Конвеєр генерації з фіксацією даних для аналізу якості (docs/quality-analysis.md, фаза 1B).
 * Ніколи не кидає помилок: повертає результат для маршруту та запис GenerationRun.
 * На помилці `outcome.error` — той самий об'єкт/повідомлення, які раніше кидав старий код,
 * тож маршрути повертають ті самі статуси й тексти.
 */
import type { LlmCallOverride, LlmProvider } from "@/lib/ai/llm-completion";
import { requestOllamaCompletion } from "@/lib/ai/ollama-completion";
import type { LlmCallResult, LlmMessage } from "@/lib/ai/llm-completion";
import type { PromptLimits } from "@/lib/ai/test-generation-messages";
import {
  normalizeAiJsonToCreatePayloadDetailed,
  normalizeRegeneratedQuestionsJsonDetailed,
  type NormalizationTransformation,
} from "@/lib/ai/normalize-ai-test-detailed";
import { requestOpenAiCompletion } from "@/lib/ai/openai-completion";
import { parseJsonFromLlmOutputDetailed } from "@/lib/ai/parse-llm-json";
import {
  buildGenerationPrompt,
  buildRegeneratePrompt,
  promptVariantSha256,
  variantKey,
  type BuiltPrompt,
  type RegeneratePromptInput,
} from "@/lib/ai/prompt-variants";
import {
  computeDocumentPromptMeta,
  resolveAiProvider,
} from "@/lib/ai/test-generation-messages";
import {
  GENERATION_PIPELINE_VERSION,
  type ExperimentRunInfo,
  type GenerationRunRecord,
} from "@/lib/generation-runs/generation-run-record";
import { sha256 } from "@/lib/utils/hash";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import type { AiGeneratedTestBundle, CreateTestPayload, Question } from "@/types/test";

export type SourceFileInfo = {
  filename?: string;
  extension: "pdf" | "docx" | "txt" | null;
  extractor?: { id: string; version: string };
};

export type CaptureResult<T> = {
  outcome: { ok: true; value: T } | { ok: false; error: unknown };
  record: GenerationRunRecord;
};

type NormalizeStep<T> =
  | {
      ok: true;
      value: T;
      stored: CreateTestPayload | { questions: Question[] };
      transformations: NormalizationTransformation[];
    }
  | { ok: false; error: unknown; transformations: NormalizationTransformation[] };

const RESPONSE_STATUS = {
  config: "config_error",
  http: "http_error",
  network: "network_error",
} as const;

function callProvider(messages: LlmMessage[]): Promise<LlmCallResult> {
  if (resolveAiProvider() === "ollama") {
    return requestOllamaCompletion(messages);
  }
  return requestOpenAiCompletion(messages);
}

/** Явно заданий генератор (експеримент): провайдер обирається конфігурацією, а не env */
export function callGenerator(
  provider: LlmProvider,
  messages: LlmMessage[],
  override: LlmCallOverride,
): Promise<LlmCallResult> {
  if (provider === "ollama") {
    return requestOllamaCompletion(messages, override);
  }
  return requestOpenAiCompletion(messages, override);
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isPlainObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Ключі, які MongoDB/Mongoose можуть відхилити у Mixed-полі */
function hasUnsafeKeys(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasUnsafeKeys);
  }
  if (isPlainObject(value)) {
    return Object.entries(value as Record<string, unknown>).some(
      ([key, v]) => key.startsWith("$") || key.includes(".") || hasUnsafeKeys(v),
    );
  }
  return false;
}

function buildSource(
  prompt: BuiltPrompt,
  file: SourceFileInfo | undefined,
): GenerationRunRecord["source"] {
  const excerpt = prompt.excerpt;
  if (!excerpt) {
    return undefined;
  }
  return {
    ...(file?.filename !== undefined ? { filename: file.filename } : {}),
    extension: file?.extension ?? null,
    ...(file?.extractor ? { extractor: file.extractor } : {}),
    normalizedText: {
      chars: excerpt.source.length,
      sha256: sha256(excerpt.source),
    },
    excerpt: {
      text: excerpt.text,
      start: 0,
      end: excerpt.end,
      chars: excerpt.text.length,
      sha256: sha256(excerpt.text),
      truncated: excerpt.truncated,
    },
  };
}

async function captureGeneration<T>(args: {
  prompt: BuiltPrompt;
  kind: GenerationRunRecord["kind"];
  parentRunId?: string;
  request: GenerationRunRecord["request"];
  file?: SourceFileInfo;
  normalize: (raw: unknown) => NormalizeStep<T>;
  /** Експеримент: явний генератор і прив'язка до умови; без нього — поведінка застосунку */
  experiment?: {
    info: ExperimentRunInfo;
    call: (messages: LlmMessage[]) => Promise<LlmCallResult>;
    modelDigest?: string;
  };
}): Promise<CaptureResult<T>> {
  const { prompt } = args;
  const call = await (args.experiment ? args.experiment.call(prompt.messages) : callProvider(prompt.messages));
  const appCommit = process.env.APP_COMMIT?.trim();

  const record: GenerationRunRecord = {
    pipelineVersion: GENERATION_PIPELINE_VERSION,
    ...(appCommit ? { appCommit } : {}),
    origin: args.experiment ? "experiment" : "app",
    ...(args.experiment ? { experiment: args.experiment.info } : {}),
    kind: args.kind,
    ...(args.parentRunId ? { parentRunId: args.parentRunId } : {}),
    request: args.request,
    ...(prompt.excerpt ? { source: buildSource(prompt, args.file) } : {}),
    llm: {
      provider: call.config.provider,
      baseUrl: call.config.baseUrl,
      requestedModel: call.config.requestedModel,
      // true лише для зафіксованої конфігурації експерименту (D22), перевіреної раннером
      pinned: Boolean(args.experiment),
      ...(args.experiment?.modelDigest ? { modelDigest: args.experiment.modelDigest } : {}),
      params: { ...call.config.params },
    },
    prompt: {
      variantId: prompt.variant.id,
      variantVersion: prompt.variant.version,
      outputContract: prompt.outputContract,
      ...(prompt.outputContract === "test-json@1"
        ? { variantSha256: promptVariantSha256(variantKey(prompt.variant)) }
        : {}),
      excerptMaxChars: prompt.limits.excerptMaxChars,
      descriptionMaxChars: prompt.limits.descriptionMaxChars,
      systemPrompt: prompt.systemPrompt,
      userPrompt: prompt.userPrompt,
      messagesSha256: sha256(JSON.stringify(prompt.messages)),
    },
    response: { status: "ok" },
    parse: { status: "skipped", recovery: null, repairs: [] },
    normalization: { status: "skipped", transformations: [] },
    outcome: "infrastructure_failed",
  };

  if (!call.ok) {
    record.response = {
      status: RESPONSE_STATUS[call.kind],
      ...(call.httpStatus !== undefined ? { httpStatus: call.httpStatus } : {}),
      ...(call.latencyMs !== undefined ? { latencyMs: call.latencyMs } : {}),
      errorMessage: errorMessageOf(call.error),
    };
    return { outcome: { ok: false, error: call.error }, record };
  }

  const { completion } = call;
  if (completion.resolvedModel !== undefined) {
    record.llm.resolvedModel = completion.resolvedModel;
  }
  record.response = {
    status: "ok",
    httpStatus: completion.httpStatus,
    ...(completion.rawText !== null ? { rawText: completion.rawText } : {}),
    ...(completion.finishReason !== undefined
      ? { finishReason: completion.finishReason }
      : {}),
    ...(completion.usage ? { usage: completion.usage } : {}),
    ...(completion.providerResponseId !== undefined
      ? { providerResponseId: completion.providerResponseId }
      : {}),
    latencyMs: completion.latencyMs,
    ...(completion.providerDurationMs !== undefined
      ? { providerDurationMs: completion.providerDurationMs }
      : {}),
  };

  const parsed = parseJsonFromLlmOutputDetailed(completion.rawText ?? "");
  if (!parsed.ok) {
    record.parse = {
      status: "failed",
      recovery: null,
      repairs: parsed.repairs,
      errorMessage: parsed.errorMessage,
    };
    record.outcome = "generation_failed";
    return { outcome: { ok: false, error: new Error(parsed.errorMessage) }, record };
  }

  const nonObject = !isPlainObject(parsed.value);
  record.parse = {
    status: nonObject ? "non_object" : parsed.strict ? "strict" : "recovered",
    recovery: parsed.recovery,
    repairs: parsed.repairs,
    ...(hasUnsafeKeys(parsed.value)
      ? { parsedJsonString: JSON.stringify(parsed.value) }
      : { parsedJson: parsed.value }),
  };

  const normalized = args.normalize(parsed.value);
  if (!normalized.ok) {
    record.normalization = {
      status: "failed",
      transformations: normalized.transformations,
      errorMessage: errorMessageOf(normalized.error),
    };
    record.outcome = nonObject ? "generation_failed" : "normalization_failed";
    return { outcome: { ok: false, error: normalized.error }, record };
  }

  record.normalization = {
    status: "ok",
    transformations: normalized.transformations,
    payload: normalized.stored,
  };
  record.outcome = "succeeded";
  return { outcome: { ok: true, value: normalized.value }, record };
}

export type ExperimentGenerationSpec = {
  info: ExperimentRunInfo;
  provider: LlmProvider;
  override: LlmCallOverride;
  /** Ключ варіанта промпту, напр. "few-shot@1" */
  variant: string;
  /** Фіксовані для всього експерименту, незалежно від провайдера */
  limits: PromptLimits;
  modelDigest?: string;
};

/** Генерація в межах експерименту: той самий конвеєр і нормалізація, що й у застосунку */
export function generateTestForExperiment(
  params: GenerateTestRequest,
  spec: ExperimentGenerationSpec,
  file?: SourceFileInfo,
): Promise<CaptureResult<AiGeneratedTestBundle>> {
  const prompt = buildGenerationPrompt(params, { variant: spec.variant, limits: spec.limits });
  return captureGeneration({
    prompt,
    kind: "full",
    file,
    request: {
      mode: prompt.excerpt ? "document" : "topic",
      topic: params.topic,
      description: params.description,
      difficulty: params.difficulty,
      questionCount: params.questionCount,
      questionTypes: params.questionTypes,
    },
    normalize: (raw) => normalizeFullTest(params, raw),
    experiment: {
      info: spec.info,
      call: (messages) => callGenerator(spec.provider, messages, spec.override),
      modelDigest: spec.modelDigest,
    },
  });
}

function normalizeFullTest(
  params: GenerateTestRequest,
  raw: unknown,
): NormalizeStep<AiGeneratedTestBundle> {
  const result = normalizeAiJsonToCreatePayloadDetailed(raw, {
    topic: params.topic,
    difficulty: params.difficulty,
    questionCount: params.questionCount,
    questionTypes: params.questionTypes,
  });
  if (!result.ok) {
    return result;
  }
  const meta = computeDocumentPromptMeta(params);
  const bundle: AiGeneratedTestBundle = meta
    ? { test: result.payload, meta }
    : { test: result.payload };
  return { ok: true, value: bundle, stored: result.payload, transformations: result.transformations };
}

export function generateTestWithCapture(
  params: GenerateTestRequest,
  file?: SourceFileInfo,
): Promise<CaptureResult<AiGeneratedTestBundle>> {
  const prompt = buildGenerationPrompt(params);
  return captureGeneration({
    prompt,
    kind: "full",
    file,
    request: {
      mode: prompt.excerpt ? "document" : "topic",
      topic: params.topic,
      description: params.description,
      difficulty: params.difficulty,
      questionCount: params.questionCount,
      questionTypes: params.questionTypes,
    },
    normalize: (raw) => {
      const result = normalizeAiJsonToCreatePayloadDetailed(raw, {
        topic: params.topic,
        difficulty: params.difficulty,
        questionCount: params.questionCount,
        questionTypes: params.questionTypes,
      });
      if (!result.ok) {
        return result;
      }
      const meta = computeDocumentPromptMeta(params);
      const bundle: AiGeneratedTestBundle = meta
        ? { test: result.payload, meta }
        : { test: result.payload };
      return {
        ok: true,
        value: bundle,
        stored: result.payload,
        transformations: result.transformations,
      };
    },
  });
}

export function regenerateQuestionsWithCapture(
  input: RegeneratePromptInput,
  parentRunId?: string,
): Promise<CaptureResult<Question[]>> {
  const prompt = buildRegeneratePrompt(input);
  return captureGeneration({
    prompt,
    kind: "regenerate",
    parentRunId,
    request: {
      mode: prompt.excerpt ? "document" : "topic",
      topic: input.topic,
      description: input.description,
      difficulty: input.difficulty,
      questionCount: input.sortedIndices0.length,
      questionTypes: input.questionTypes,
      regenerate: { questionIndices: input.sortedIndices0 },
    },
    normalize: (raw) => {
      const result = normalizeRegeneratedQuestionsJsonDetailed(
        raw,
        input.sortedIndices0.length,
        input.questionTypes,
      );
      if (!result.ok) {
        return result;
      }
      return {
        ok: true,
        value: result.questions,
        stored: { questions: result.questions },
        transformations: result.transformations,
      };
    },
  });
}
