/** Мок Ollama для тестів аналізу: /api/tags, /api/embed, /api/chat (суддя). Без реальних викликів. */
import { vi } from "vitest";

export const EMBED_MODEL = "qwen3-embedding:0.6b";
export const EMBED_DIGEST = "ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d";
export const JUDGE_MODEL = "qwen3:4b-instruct";
export const JUDGE_DIGEST = "0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0";

const DIM = 1024;

/** Детермінований «мішок слів» розмірності 1024 (ненормалізований, ніколи не нульовий) */
export function fakeEmbedding(text: string): number[] {
  const v = new Array<number>(DIM).fill(0);
  for (const word of text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    let h = 0;
    for (const ch of word) {
      h = (h * 31 + ch.codePointAt(0)!) % DIM;
    }
    v[h]! += 1;
  }
  v[DIM - 1]! += 0.5;
  return v;
}

/** Індекси дистракторів, перелічені в промпті distractor-judge@1 */
export function promptDistractorIndices(userPrompt: string): number[] {
  return [...userPrompt.matchAll(/^- index (\d+): /gm)].map((m) => Number(m[1]));
}

export type Reply = { status?: number; body: string };
export type ChatHandler = (userPrompt: string) => Reply;

/** Валідна відповідь судді; verdict(index) задає булеві значення */
export function judgeReply(
  userPrompt: string,
  verdict: (index: number) => { validIncorrect: boolean; languageOk: boolean } = () => ({
    validIncorrect: true,
    languageOk: true,
  }),
): Reply {
  const content = JSON.stringify({
    distractors: promptDistractorIndices(userPrompt).map((index) => ({ index, ...verdict(index) })),
  });
  return {
    body: JSON.stringify({
      model: JUDGE_MODEL,
      message: { role: "assistant", content },
      done: true,
      done_reason: "stop",
      prompt_eval_count: 300,
      eval_count: 40,
    }),
  };
}

/** Відповідь /api/chat з довільним message.content */
export function judgeContent(content: string | null): Reply {
  return {
    body: JSON.stringify({ model: JUDGE_MODEL, message: { role: "assistant", content }, done: true, done_reason: "stop" }),
  };
}

export type TagsEntry = { name: string; model?: string; digest?: string; details?: Record<string, unknown> };

export const DEFAULT_TAGS: TagsEntry[] = [
  { name: EMBED_MODEL, model: EMBED_MODEL, digest: EMBED_DIGEST, details: { format: "gguf", family: "qwen3" } },
  { name: JUDGE_MODEL, model: JUDGE_MODEL, digest: JUDGE_DIGEST, details: { format: "gguf", family: "qwen3", parameter_size: "4.0B", quantization_level: "Q4_K_M" } },
];

export function mockOllama(
  options: {
    tags?: TagsEntry[];
    chat?: ChatHandler;
    embed?: (input: string[]) => Reply;
  } = {},
) {
  const tags = options.tags ?? DEFAULT_TAGS;
  const chat = options.chat ?? ((p) => judgeReply(p));
  const embed: (input: string[]) => Reply =
    options.embed ??
    ((input) => ({ body: JSON.stringify({ model: EMBED_MODEL, embeddings: input.map(fakeEmbedding) }) }));

  const fn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url, init) => {
    if (url.endsWith("/api/tags")) {
      return new Response(JSON.stringify({ models: tags }), { status: 200 });
    }
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const reply = url.endsWith("/api/chat")
      ? chat(String((body.messages as { content: string }[])[1]!.content))
      : embed(body.input as string[]);
    return new Response(reply.body, { status: reply.status ?? 200 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

export function callsTo(fn: ReturnType<typeof mockOllama>, endpoint: string) {
  return fn.mock.calls
    .filter(([url]) => url.endsWith(endpoint))
    .map(([url, init]) => ({ url, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined }));
}
