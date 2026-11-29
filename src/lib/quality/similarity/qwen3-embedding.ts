/**
 * qwen3-embedding@1 (docs/quality-analysis.md §6.8): єдиний зафіксований контекстний бекенд.
 * Ollama POST /api/embed, модель qwen3-embedding:0.6b, розмірність 1024, без інструкцій,
 * truncate: false, явна L2-нормалізація, косинус = скалярний добуток.
 * Ревізія моделі зафіксована digest-ом (частина configHash) і звіряється з Ollama перед аналізом.
 * Будь-яка невідповідність відповіді — явна помилка (EmbeddingBackendError), без тихих підстановок.
 */
import { resolveOllamaBaseUrl } from "@/lib/ai/ollama-completion";
import type {
  EmbeddingBackendConfig,
  PreparedSpace,
  SimilarityBackend,
  SimilarityRuntimeMetadata,
} from "@/lib/quality/similarity/similarity";

export const QWEN3_EMBEDDING_V1_CONFIG: EmbeddingBackendConfig = {
  backend: "embedding",
  version: 1,
  id: "qwen3-embedding@1",
  runtime: "ollama",
  endpoint: "/api/embed",
  model: "qwen3-embedding:0.6b",
  modelDigest: "ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d",
  dimension: 1024,
  instruction: null,
  normalization: "l2",
  truncate: false,
};

/** Розмір пакета текстів на один запит /api/embed */
export const EMBED_BATCH_SIZE = 32;

export type EmbeddingErrorCode =
  | "config"
  | "model_revision"
  | "network"
  | "http"
  | "malformed_response"
  | "vector_count"
  | "dimension"
  | "non_finite"
  | "zero_vector";

export class EmbeddingBackendError extends Error {
  constructor(
    readonly code: EmbeddingErrorCode,
    message: string,
    readonly original?: unknown,
  ) {
    super(`qwen3-embedding@1: ${message}`);
    this.name = "EmbeddingBackendError";
  }
}

/** Щільний L2-нормалізований вектор */
export type DenseVector = Float64Array;

type EmbedResponse = { model?: unknown; embeddings?: unknown; error?: unknown };
type TagsResponse = {
  models?: {
    name?: string;
    model?: string;
    digest?: string;
    details?: Record<string, unknown>;
  }[];
};

/** Модель зафіксована; OLLAMA_EMBEDDING_MODEL, якщо задано, має їй відповідати */
function assertConfiguredModel(config: EmbeddingBackendConfig) {
  const env = process.env.OLLAMA_EMBEDDING_MODEL?.trim();
  if (env && env !== config.model) {
    throw new EmbeddingBackendError(
      "config",
      `OLLAMA_EMBEDDING_MODEL="${env}" differs from the frozen model "${config.model}"`,
    );
  }
}

async function postJson(url: string, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new EmbeddingBackendError("network", `request to ${url} failed`, error);
  }
  let data: unknown;
  try {
    data = await res.json();
  } catch (error) {
    if (!res.ok) {
      throw new EmbeddingBackendError("http", `HTTP ${res.status}: ${res.statusText || "provider error"}`, error);
    }
    throw new EmbeddingBackendError("malformed_response", `HTTP ${res.status}: body is not JSON`, error);
  }
  if (!res.ok) {
    const message =
      typeof (data as EmbedResponse)?.error === "string"
        ? ((data as EmbedResponse).error as string)
        : res.statusText || "provider error";
    throw new EmbeddingBackendError("http", `HTTP ${res.status}: ${message}`);
  }
  return data;
}

/** Перевіряє один вектор і повертає його L2-нормалізовану копію */
export function validateAndNormalize(
  raw: unknown,
  dimension: number,
  position: number,
): DenseVector {
  if (!Array.isArray(raw)) {
    throw new EmbeddingBackendError("malformed_response", `embedding ${position} is not an array`);
  }
  if (raw.length !== dimension) {
    throw new EmbeddingBackendError(
      "dimension",
      `embedding ${position} has dimension ${raw.length}, expected ${dimension}`,
    );
  }
  const vector = new Float64Array(dimension);
  let norm = 0;
  for (let k = 0; k < dimension; k++) {
    const x = raw[k];
    if (typeof x !== "number" || !Number.isFinite(x)) {
      throw new EmbeddingBackendError("non_finite", `embedding ${position} has a non-finite value at ${k}`);
    }
    vector[k] = x;
    norm += x * x;
  }
  if (norm === 0) {
    throw new EmbeddingBackendError("zero_vector", `embedding ${position} has zero length`);
  }
  const length = Math.sqrt(norm);
  for (let k = 0; k < dimension; k++) {
    vector[k]! /= length;
  }
  return vector;
}

async function embedBatch(
  baseUrl: string,
  config: EmbeddingBackendConfig,
  texts: string[],
  offset: number,
): Promise<{ vectors: DenseVector[]; model?: string }> {
  const data = (await postJson(`${baseUrl}${config.endpoint}`, {
    model: config.model,
    input: texts,
    truncate: config.truncate,
  })) as EmbedResponse;
  if (typeof data !== "object" || data === null || !Array.isArray(data.embeddings)) {
    throw new EmbeddingBackendError("malformed_response", "response has no embeddings array");
  }
  if (data.embeddings.length !== texts.length) {
    throw new EmbeddingBackendError(
      "vector_count",
      `received ${data.embeddings.length} embeddings for ${texts.length} inputs`,
    );
  }
  return {
    vectors: data.embeddings.map((e, i) => validateAndNormalize(e, config.dimension, offset + i)),
    ...(typeof data.model === "string" ? { model: data.model } : {}),
  };
}

function stripDigestPrefix(digest: string): string {
  return digest.replace(/^sha256:/i, "").toLowerCase();
}

/**
 * Звіряє встановлену ревізію моделі з зафіксованим digest (GET /api/tags).
 * Якщо digest неможливо отримати або він інший — явна помилка: аналіз іншою ревізією не виконується.
 * Повертає діагностичні дані моделі.
 */
async function verifyModelRevision(
  baseUrl: string,
  config: EmbeddingBackendConfig,
): Promise<SimilarityRuntimeMetadata> {
  let tags: TagsResponse;
  try {
    const res = await fetch(`${baseUrl}/api/tags`);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    tags = (await res.json()) as TagsResponse;
  } catch (error) {
    throw new EmbeddingBackendError(
      "model_revision",
      `cannot verify the model digest: GET /api/tags failed`,
      error,
    );
  }
  const entry = tags.models?.find((m) => m.name === config.model || m.model === config.model);
  if (!entry || typeof entry.digest !== "string" || !entry.digest) {
    throw new EmbeddingBackendError(
      "model_revision",
      `model "${config.model}" with a digest is not listed by Ollama`,
    );
  }
  const observed = stripDigestPrefix(entry.digest);
  if (observed !== config.modelDigest) {
    throw new EmbeddingBackendError(
      "model_revision",
      `installed "${config.model}" has digest ${observed}, expected the frozen ${config.modelDigest}`,
    );
  }
  const details: SimilarityRuntimeMetadata = {};
  for (const key of ["format", "family", "parameter_size", "quantization_level"]) {
    const v = entry.details?.[key];
    if (typeof v === "string") {
      details[`model_${key}`] = v;
    }
  }
  return { modelDigest: observed, ...details };
}

export function createQwen3EmbeddingBackend(
  config: EmbeddingBackendConfig = QWEN3_EMBEDDING_V1_CONFIG,
): SimilarityBackend<DenseVector> {
  return {
    id: "embedding",
    version: config.version,
    describe: () => ({ ...config }),
    async prepare(reference: string[]): Promise<PreparedSpace<DenseVector>> {
      assertConfiguredModel(config);
      const baseUrl = resolveOllamaBaseUrl();
      // Спершу ревізія моделі: без підтвердженого digest ембединги не обчислюються
      const modelInfo = await verifyModelRevision(baseUrl, config);
      const cache = new Map<string, DenseVector>();
      let resolvedModel: string | undefined;

      const vectorize = async (texts: string[]): Promise<DenseVector[]> => {
        const missing = [...new Set(texts.filter((t) => !cache.has(t)))];
        for (let start = 0; start < missing.length; start += EMBED_BATCH_SIZE) {
          const batch = missing.slice(start, start + EMBED_BATCH_SIZE);
          const result = await embedBatch(baseUrl, config, batch, start);
          resolvedModel ??= result.model;
          batch.forEach((t, i) => cache.set(t, result.vectors[i]!));
        }
        return texts.map((t) => cache.get(t)!);
      };

      // Еталонні тексти (чанки) вбудовуються одразу: помилка виникає до обчислення метрик
      await vectorize(reference);
      const metadata: SimilarityRuntimeMetadata = {
        baseUrl,
        ...modelInfo,
        ...(resolvedModel !== undefined ? { resolvedModel } : {}),
      };

      return {
        vectorize: async (texts) => {
          const vectors = await vectorize(texts);
          if (resolvedModel !== undefined) {
            metadata.resolvedModel = resolvedModel;
          }
          return vectors;
        },
        cosine: (a, b) => {
          let dot = 0;
          for (let k = 0; k < a.length; k++) {
            dot += a[k]! * b[k]!;
          }
          return dot;
        },
        // Нульові вектори відхиляються під час перевірки, тож простір їх не містить
        isZero: () => false,
        metadata,
      };
    },
  };
}
