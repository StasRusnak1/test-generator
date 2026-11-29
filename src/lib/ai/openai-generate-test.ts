import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import { parseJsonFromLlmOutput } from "@/lib/ai/parse-llm-json";
import { requestOpenAiCompletion } from "@/lib/ai/openai-completion";
import type { LlmMessage } from "@/lib/ai/llm-completion";
import {
  buildTestGenerationUserMessage,
  TEST_GENERATION_SYSTEM_PROMPT,
} from "@/lib/ai/test-generation-messages";

/** Спільна для генерації й перегенерації обробка відповіді OpenAI (старий API з кидком помилок). */
export async function fetchOpenAiJson(messages: LlmMessage[]): Promise<unknown> {
  const result = await requestOpenAiCompletion(messages);
  if (!result.ok) {
    throw result.error;
  }

  const content = result.completion.rawText;
  if (!content?.trim()) {
    throw new Error("Порожня відповідь моделі");
  }

  try {
    return parseJsonFromLlmOutput(content);
  } catch {
    throw new Error("Модель повернула некоректний JSON");
  }
}

export async function fetchOpenAiGeneratedTestJson(
  params: GenerateTestRequest,
): Promise<unknown> {
  return fetchOpenAiJson([
    { role: "system", content: TEST_GENERATION_SYSTEM_PROMPT },
    { role: "user", content: buildTestGenerationUserMessage(params) },
  ]);
}
