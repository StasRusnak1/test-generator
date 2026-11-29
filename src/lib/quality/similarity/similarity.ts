/**
 * Спільний інтерфейс бекендів подібності (docs/quality-analysis.md §8) та допоміжні
 * функції для майбутніх метрик релевантності й різноманітності.
 */
export type TfIdfBackendConfig = {
  backend: "tfidf";
  version: 1;
  stopwords: string;
  tokenizer: string;
};

/** qwen3-embedding@1 — єдиний зафіксований контекстний бекенд (§6.8) */
export type EmbeddingBackendConfig = {
  backend: "embedding";
  version: 1;
  id: "qwen3-embedding@1";
  runtime: "ollama";
  endpoint: "/api/embed";
  model: "qwen3-embedding:0.6b";
  /** Зафіксований digest моделі Ollama (без префікса sha256:); перевіряється під час виконання */
  modelDigest: "ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d";
  dimension: 1024;
  /** Інструкції/префікси для входу не використовуються */
  instruction: null;
  normalization: "l2";
  truncate: false;
};

export type SimilarityBackendConfig = TfIdfBackendConfig | EmbeddingBackendConfig;

/** Дані середовища виконання (не входять у configHash), напр. digest моделі Ollama */
export type SimilarityRuntimeMetadata = Record<string, string | number | boolean>;

export interface PreparedSpace<V> {
  vectorize(texts: string[]): Promise<V[]>;
  /** Сирий косинус; 0, якщо хоча б один вектор нульовий */
  cosine(a: V, b: V): number;
  isZero(v: V): boolean;
  metadata?: SimilarityRuntimeMetadata;
}

export interface SimilarityBackend<V> {
  id: SimilarityBackendConfig["backend"];
  version: number;
  describe(): SimilarityBackendConfig;
  /** Навчається на еталонному корпусі (чанках), де метод цього потребує (TF-IDF) */
  prepare(reference: string[]): Promise<PreparedSpace<V>>;
}

export const SIMILARITY_MAPPING_ID = "clamp01@1" as const;

/** clamp01@1 (S4): значення метрик у [0,1]; сирий косинус зберігається окремо */
export function clamp01(cos: number): number {
  return Math.min(1, Math.max(0, cos));
}

export type ScoredPair = {
  rawSimilarity: number;
  similarity01: number;
};

export type CrossSimilarity = {
  /** [query][reference] */
  matrix: ScoredPair[][];
  zeroQueries: number[];
  zeroReferences: number[];
};

/** Подібність кожного запиту до кожного еталона (напр., питання × чанки) */
export async function crossSimilarity<V>(
  space: PreparedSpace<V>,
  queries: string[],
  references: string[],
): Promise<CrossSimilarity> {
  const [q, r] = await Promise.all([
    space.vectorize(queries),
    space.vectorize(references),
  ]);
  return {
    matrix: q.map((qv) =>
      r.map((rv) => {
        const raw = space.cosine(qv, rv);
        return { rawSimilarity: raw, similarity01: clamp01(raw) };
      }),
    ),
    zeroQueries: zeroIndices(space, q),
    zeroReferences: zeroIndices(space, r),
  };
}

export type PairwiseSimilarity = {
  pairs: ({ i: number; j: number } & ScoredPair)[];
  zeroVectors: number[];
};

/** Подібність усіх пар i < j (напр., питання × питання) */
export async function pairwiseSimilarity<V>(
  space: PreparedSpace<V>,
  texts: string[],
): Promise<PairwiseSimilarity> {
  const vectors = await space.vectorize(texts);
  const pairs: PairwiseSimilarity["pairs"] = [];
  for (let i = 0; i < vectors.length; i++) {
    for (let j = i + 1; j < vectors.length; j++) {
      const raw = space.cosine(vectors[i]!, vectors[j]!);
      pairs.push({ i, j, rawSimilarity: raw, similarity01: clamp01(raw) });
    }
  }
  return { pairs, zeroVectors: zeroIndices(space, vectors) };
}

function zeroIndices<V>(space: PreparedSpace<V>, vectors: V[]): number[] {
  return vectors.flatMap((v, i) => (space.isZero(v) ? [i] : []));
}
