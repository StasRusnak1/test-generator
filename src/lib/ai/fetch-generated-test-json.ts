import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import { fetchOllamaLlmText } from "@/lib/ai/ollama-completion";
import { fetchOpenAiGeneratedTestJson } from "@/lib/ai/openai-generate-test";
import { parseJsonFromLlmOutput } from "@/lib/ai/parse-llm-json";
import {
  buildTestGenerationUserMessage,
  resolveAiProvider,
  TEST_GENERATION_SYSTEM_PROMPT,
} from "@/lib/ai/test-generation-messages";

export async function fetchGeneratedTestJson(
  params: GenerateTestRequest,
): Promise<unknown> {
  if (resolveAiProvider() === "ollama") {
    const content = await fetchOllamaLlmText([
      { role: "system", content: TEST_GENERATION_SYSTEM_PROMPT },
      { role: "user", content: buildTestGenerationUserMessage(params) },
    ]);
    return parseJsonFromLlmOutput(content);
  }
  return fetchOpenAiGeneratedTestJson(params);
}
