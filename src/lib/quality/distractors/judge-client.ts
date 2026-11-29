/**
 * Клієнт зафіксованого судді distractor-judge@1 (Ollama POST /api/chat, §6.4.4).
 * Інфраструктурні збої (мережа, HTTP, конверт відповіді не JSON, модель/digest) — DistractorJudgeError:
 * аналіз завершується явною помилкою. Вміст message.content повертається дослівно.
 */
import { resolveOllamaBaseUrl } from "@/lib/ai/ollama-completion";
import { DISTRACTOR_JUDGE_PROMPT_SHA256 } from "@/lib/quality/distractors/judge-prompt";
import type { DistractorJudgeConfig } from "@/lib/quality/types";

export const DISTRACTOR_JUDGE_V1_CONFIG: DistractorJudgeConfig = {
  id: "distractor-judge@1",
  runtime: "ollama",
  endpoint: "/api/chat",
  model: "qwen3:4b-instruct",
  modelDigest: "0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0",
  temperature: 0,
  seed: 0,
  think: false,
  stream: false,
  format: "json",
  promptVersion: "distractor-judge@1",
  promptSha256: DISTRACTOR_JUDGE_PROMPT_SHA256,
};

export type JudgeErrorCode = "config" | "network" | "http" | "malformed_response" | "model_revision";

export class DistractorJudgeError extends Error {
  constructor(
    readonly code: JudgeErrorCode,
    message: string,
    readonly original?: unknown,
  ) {
    super(`distractor-judge@1: ${message}`);
    this.name = "DistractorJudgeError";
  }
}

export type JudgeResponse = {
  rawResponse: string | null;
  doneReason?: string;
  usage?: { promptTokens?: number; completionTokens?: number };
  latencyMs: number;
};

type ChatEnvelope = {
  model?: unknown;
  message?: { content?: unknown };
  done_reason?: unknown;
  prompt_eval_count?: unknown;
  eval_count?: unknown;
  error?: unknown;
};

type TagsResponse = {
  models?: { name?: string; model?: string; digest?: string; details?: Record<string, unknown> }[];
};

export type JudgeClient = {
  /** Перевіряє digest перед першим викликом; повертає діагностику моделі */
  verify(): Promise<Record<string, string>>;
  judge(messages: { role: "system" | "user"; content: string }[]): Promise<JudgeResponse>;
};

function stripDigestPrefix(digest: string): string {
  return digest.replace(/^sha256:/i, "").toLowerCase();
}

export function createDistractorJudgeClient(
  config: DistractorJudgeConfig = DISTRACTOR_JUDGE_V1_CONFIG,
): JudgeClient {
  const baseUrl = resolveOllamaBaseUrl();

  return {
    async verify() {
      if (config.promptSha256 !== DISTRACTOR_JUDGE_PROMPT_SHA256) {
        throw new DistractorJudgeError(
          "config",
          `config promptSha256 ${config.promptSha256} does not match the committed prompt ${DISTRACTOR_JUDGE_PROMPT_SHA256}`,
        );
      }
      let tags: TagsResponse;
      try {
        const res = await fetch(`${baseUrl}/api/tags`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        tags = (await res.json()) as TagsResponse;
      } catch (error) {
        throw new DistractorJudgeError("model_revision", "cannot verify the judge model digest: GET /api/tags failed", error);
      }
      const entry = tags.models?.find((m) => m.name === config.model || m.model === config.model);
      if (!entry || typeof entry.digest !== "string" || !entry.digest) {
        throw new DistractorJudgeError("model_revision", `judge model "${config.model}" with a digest is not listed by Ollama`);
      }
      const observed = stripDigestPrefix(entry.digest);
      if (observed !== config.modelDigest) {
        throw new DistractorJudgeError(
          "model_revision",
          `installed "${config.model}" has digest ${observed}, expected the frozen ${config.modelDigest}`,
        );
      }
      const metadata: Record<string, string> = { baseUrl, judgeModelDigest: observed };
      for (const key of ["format", "family", "parameter_size", "quantization_level"]) {
        const v = entry.details?.[key];
        if (typeof v === "string") {
          metadata[`judge_model_${key}`] = v;
        }
      }
      return metadata;
    },

    async judge(messages) {
      const started = Date.now();
      let res: Response;
      try {
        res = await fetch(`${baseUrl}${config.endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: config.model,
            messages,
            stream: config.stream,
            think: config.think,
            format: config.format,
            options: { temperature: config.temperature, seed: config.seed },
          }),
        });
      } catch (error) {
        throw new DistractorJudgeError("network", `request to ${baseUrl}${config.endpoint} failed`, error);
      }
      let data: ChatEnvelope;
      try {
        data = (await res.json()) as ChatEnvelope;
      } catch (error) {
        throw new DistractorJudgeError(
          res.ok ? "malformed_response" : "http",
          `HTTP ${res.status}: response envelope is not JSON`,
          error,
        );
      }
      if (!res.ok) {
        const message = typeof data.error === "string" ? data.error : res.statusText || "provider error";
        throw new DistractorJudgeError("http", `HTTP ${res.status}: ${message}`);
      }
      const content = data.message?.content;
      const num = (v: unknown) => (typeof v === "number" ? v : undefined);
      const promptTokens = num(data.prompt_eval_count);
      const completionTokens = num(data.eval_count);
      return {
        rawResponse: typeof content === "string" ? content : null,
        ...(typeof data.done_reason === "string" ? { doneReason: data.done_reason } : {}),
        ...(promptTokens !== undefined || completionTokens !== undefined
          ? { usage: { promptTokens, completionTokens } }
          : {}),
        latencyMs: Date.now() - started,
      };
    },
  };
}
