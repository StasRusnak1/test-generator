import { parseJsonFromLlmOutput } from "@/lib/ai/parse-llm-json";
import { fetchOllamaLlmText } from "@/lib/ai/ollama-completion";
import { fetchOpenAiJson } from "@/lib/ai/openai-generate-test";
import {
  buildRegenerateQuestionsUserMessage,
  REGENERATE_SYSTEM_PROMPT,
} from "@/lib/ai/regenerate-questions-messages";
import { resolveAiProvider } from "@/lib/ai/test-generation-messages";

type RegenerateInput = Parameters<typeof buildRegenerateQuestionsUserMessage>[0];

async function fetchOpenAiRegeneratedJson(
  userContent: string,
): Promise<unknown> {
  return fetchOpenAiJson([
    { role: "system", content: REGENERATE_SYSTEM_PROMPT },
    { role: "user", content: userContent },
  ]);
}

export async function fetchRegeneratedQuestionsJson(
  input: RegenerateInput,
): Promise<unknown> {
  const userContent = buildRegenerateQuestionsUserMessage(input);
  if (resolveAiProvider() === "ollama") {
    const content = await fetchOllamaLlmText([
      { role: "system", content: REGENERATE_SYSTEM_PROMPT },
      { role: "user", content: userContent },
    ]);
    return parseJsonFromLlmOutput(content);
  }
  return fetchOpenAiRegeneratedJson(userContent);
}
