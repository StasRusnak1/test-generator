import {
  postChatCompletion,
  type LlmCallConfig,
  type LlmCallOverride,
  type LlmCallResult,
  type LlmMessage,
} from "@/lib/ai/llm-completion";

export function resolveOpenAiCallConfig(override: LlmCallOverride = {}): LlmCallConfig {
  return {
    provider: "openai",
    baseUrl:
      override.baseUrl?.replace(/\/$/, "") ||
      process.env.OPENAI_API_BASE?.trim().replace(/\/$/, "") ||
      "https://api.openai.com/v1",
    requestedModel: override.model || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    params: {
      temperature: override.temperature ?? 0.65,
      ...(override.maxTokens !== undefined ? { maxTokens: override.maxTokens } : {}),
      responseFormat: "json_object",
      ...(override.seed !== undefined ? { seed: override.seed } : {}),
    },
  };
}

/** Єдиний низькорівневий виклик OpenAI chat completions (генерація та перегенерація). */
export async function requestOpenAiCompletion(
  messages: LlmMessage[],
  override?: LlmCallOverride,
): Promise<LlmCallResult> {
  const config = resolveOpenAiCallConfig(override);
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      config,
      kind: "config",
      error: new Error("OPENAI_API_KEY не налаштовано"),
    };
  }

  return postChatCompletion(
    config,
    apiKey,
    {
      model: config.requestedModel,
      temperature: config.params.temperature,
      ...(config.params.maxTokens !== undefined ? { max_tokens: config.params.maxTokens } : {}),
      ...(config.params.seed !== undefined ? { seed: config.params.seed } : {}),
      response_format: { type: "json_object" },
      messages,
    },
    (data, res) =>
      data.error?.message || res.statusText || "Помилка OpenAI API",
  );
}
