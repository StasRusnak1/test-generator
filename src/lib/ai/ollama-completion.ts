import type {
  LlmCallConfig,
  LlmCallOverride,
  LlmCallResult,
  LlmCompletion,
  LlmMessage,
} from "@/lib/ai/llm-completion";

const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
const DEFAULT_OLLAMA_MODEL = "qwen3:8b";
/**
 * Без явного num_ctx Ollama бере власне типове вікно (часто 4096 токенів), і промпти з документом
 * відхиляються або обрізаються. Так само, як у фінальному експерименті (num_ctx 16384).
 */
export const DEFAULT_OLLAMA_NUM_CTX = 16384;

/** Відповідь POST /api/chat з stream: false */
type OllamaChatResponse = {
  model?: string;
  message?: { role?: string; content?: string | null };
  done?: boolean;
  done_reason?: string;
  /** наносекунди */
  total_duration?: number;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
};

/** Базова адреса Ollama (спільна для генерації та ембедингів) */
export function resolveOllamaBaseUrl(): string {
  return (
    process.env.OLLAMA_BASE_URL?.trim().replace(/\/$/, "") ||
    DEFAULT_OLLAMA_BASE_URL
  );
}

function parseNumCtx(raw: string | undefined): number | undefined {
  const n = Number.parseInt(raw?.trim() ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function resolveOllamaCallConfig(override: LlmCallOverride = {}): LlmCallConfig {
  const model = override.model || process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
  // Експеримент задає numCtx явно; генерація застосунку — OLLAMA_NUM_CTX або типове значення
  const numCtx =
    override.numCtx ?? parseNumCtx(process.env.OLLAMA_NUM_CTX) ?? DEFAULT_OLLAMA_NUM_CTX;
  // qwen3 за замовчуванням «думає»; вимикаємо, щоб content містив лише JSON
  const think = override.think ?? (/^qwen3/i.test(model) ? false : undefined);
  return {
    provider: "ollama",
    baseUrl: override.baseUrl?.replace(/\/$/, "") || resolveOllamaBaseUrl(),
    requestedModel: model,
    params: {
      temperature: override.temperature ?? 0.65,
      ...(override.maxTokens !== undefined ? { maxTokens: override.maxTokens } : {}),
      responseFormat: "json",
      ...(think !== undefined ? { think } : {}),
      ...(numCtx !== undefined ? { numCtx } : {}),
      ...(override.seed !== undefined ? { seed: override.seed } : {}),
    },
  };
}

function completionFromOllama(
  data: OllamaChatResponse,
  httpStatus: number,
  latencyMs: number,
): LlmCompletion {
  const promptTokens = data.prompt_eval_count;
  const completionTokens = data.eval_count;
  const hasUsage = promptTokens !== undefined || completionTokens !== undefined;
  return {
    rawText: data.message?.content ?? null,
    resolvedModel: data.model,
    finishReason: data.done_reason,
    usage: hasUsage
      ? {
          promptTokens,
          completionTokens,
          totalTokens:
            promptTokens !== undefined && completionTokens !== undefined
              ? promptTokens + completionTokens
              : undefined,
        }
      : undefined,
    httpStatus,
    latencyMs,
    providerDurationMs:
      data.total_duration !== undefined
        ? data.total_duration / 1_000_000
        : undefined,
  };
}

/** Низькорівневий виклик Ollama POST /api/chat без кидання помилок; API-ключ не потрібен. */
export async function requestOllamaCompletion(
  messages: LlmMessage[],
  override?: LlmCallOverride,
): Promise<LlmCallResult> {
  const config = resolveOllamaCallConfig(override);
  const { params } = config;
  const started = Date.now();

  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.requestedModel,
        messages,
        stream: false,
        ...(params.think !== undefined ? { think: params.think } : {}),
        format: "json",
        options: {
          temperature: params.temperature,
          ...(params.numCtx !== undefined ? { num_ctx: params.numCtx } : {}),
          ...(params.maxTokens !== undefined ? { num_predict: params.maxTokens } : {}),
          ...(params.seed !== undefined ? { seed: params.seed } : {}),
        },
      }),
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

  let data: OllamaChatResponse;
  try {
    data = (await res.json()) as OllamaChatResponse;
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
      error: new Error(data.error || res.statusText || "Помилка Ollama API"),
      httpStatus: res.status,
      latencyMs,
    };
  }

  return {
    ok: true,
    config,
    completion: completionFromOllama(data, res.status, latencyMs),
  };
}

/** Повертає текст відповіді моделі; кидає помилку виклику або «Порожня відповідь моделі». */
export async function fetchOllamaLlmText(messages: LlmMessage[]): Promise<string> {
  const result = await requestOllamaCompletion(messages);
  if (!result.ok) {
    throw result.error;
  }

  const content = result.completion.rawText;
  if (!content?.trim()) {
    throw new Error("Порожня відповідь моделі");
  }

  return content;
}
