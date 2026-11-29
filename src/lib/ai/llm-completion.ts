export type LlmProvider = "openai" | "ollama";

export type LlmMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type LlmCallConfig = {
  provider: LlmProvider;
  baseUrl: string;
  /** Модель, як її налаштовано */
  requestedModel: string;
  params: {
    temperature: number;
    maxTokens?: number;
    /** OpenAI: response_format json_object; Ollama: format "json" */
    responseFormat: "json_object" | "json" | null;
    /** Ollama: режим міркувань (think) для моделей, що його підтримують */
    think?: boolean;
    /** Ollama: options.num_ctx, якщо задано явно */
    numCtx?: number;
    /** Фіксований seed (лише якщо задано, напр. в експерименті) */
    seed?: number;
  };
};

/**
 * Явні параметри генератора (експериментальний раннер). Без override провайдери
 * поводяться як раніше — модель і параметри беруться з env та типових значень.
 */
export type LlmCallOverride = {
  model?: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
  seed?: number;
  /** Лише Ollama */
  numCtx?: number;
  /** Лише Ollama */
  think?: boolean;
};

export type LlmUsage = {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
};

export type LlmCompletion = {
  /** Дослівний `message.content`; null, якщо провайдер його не повернув */
  rawText: string | null;
  resolvedModel?: string;
  finishReason?: string;
  usage?: LlmUsage;
  providerResponseId?: string;
  httpStatus: number;
  /** Час від запиту до розпарсеної відповіді, виміряний застосунком */
  latencyMs: number;
  /** Тривалість, повідомлена провайдером (Ollama total_duration), у мс */
  providerDurationMs?: number;
};

export type LlmCallFailureKind = "config" | "http" | "network";

/**
 * Результат виклику без кидання помилок. `error` — рівно той об'єкт,
 * який раніше кидав відповідний провайдер (TypeError fetch, SyntaxError res.json(),
 * Error з повідомленням API тощо), щоб маршрути поводилися як раніше.
 */
export type LlmCallResult =
  | { ok: true; config: LlmCallConfig; completion: LlmCompletion }
  | {
      ok: false;
      config: LlmCallConfig;
      kind: LlmCallFailureKind;
      error: unknown;
      httpStatus?: number;
      latencyMs?: number;
    };

/** Спільна форма відповіді OpenAI-сумісного chat completions API */
export type ChatCompletionResponse = {
  id?: string;
  model?: string;
  choices?: {
    message?: { content?: string | null };
    finish_reason?: string | null;
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string };
};

export function completionFromResponse(
  data: ChatCompletionResponse,
  httpStatus: number,
  latencyMs: number,
): LlmCompletion {
  const choice = data.choices?.[0];
  return {
    rawText: choice?.message?.content ?? null,
    resolvedModel: data.model,
    finishReason: choice?.finish_reason ?? undefined,
    usage: data.usage
      ? {
          promptTokens: data.usage.prompt_tokens,
          completionTokens: data.usage.completion_tokens,
          totalTokens: data.usage.total_tokens,
        }
      : undefined,
    providerResponseId: data.id,
    httpStatus,
    latencyMs,
  };
}

/**
 * POST до `${baseUrl}/chat/completions` з тим самим порядком дій, що й раніше:
 * fetch → res.json() → перевірка res.ok. `httpErrorMessage` формує текст помилки API.
 */
export async function postChatCompletion(
  config: LlmCallConfig,
  apiKey: string,
  body: Record<string, unknown>,
  httpErrorMessage: (data: ChatCompletionResponse, res: Response) => string,
): Promise<LlmCallResult> {
  const started = Date.now();

  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    return {
      ok: false,
      config,
      kind: "network",
      error,
      latencyMs: Date.now() - started,
    };
  }

  let data: ChatCompletionResponse;
  try {
    data = (await res.json()) as ChatCompletionResponse;
  } catch (error) {
    return {
      ok: false,
      config,
      kind: "http",
      error,
      httpStatus: res.status,
      latencyMs: Date.now() - started,
    };
  }

  const latencyMs = Date.now() - started;

  if (!res.ok) {
    return {
      ok: false,
      config,
      kind: "http",
      error: new Error(httpErrorMessage(data, res)),
      httpStatus: res.status,
      latencyMs,
    };
  }

  return {
    ok: true,
    config,
    completion: completionFromResponse(data, res.status, latencyMs),
  };
}
