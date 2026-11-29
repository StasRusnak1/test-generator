/**
 * tfidf@1 (docs/quality-analysis.md §6.7): навчання лише на чанках джерела,
 * idf(t) = ln((1 + m) / (1 + df(t))) + 1, вага = сира частота × idf, L2-нормалізація.
 * Токени поза словником ігноруються; текст лише з такими токенами дає нульовий вектор.
 */
import {
  contentTokens,
  STOPWORDS_ID,
  TOKENIZER_ID,
} from "@/lib/quality/text/tokenize";
import type {
  PreparedSpace,
  SimilarityBackend,
  SimilarityBackendConfig,
} from "@/lib/quality/similarity/similarity";

/** Розріджений L2-нормалізований вектор: індекс терміна → вага */
export type SparseVector = ReadonlyMap<number, number>;

export type TfIdfModel = {
  /** Термін → індекс; порядок — перша поява в чанках */
  vocabulary: ReadonlyMap<string, number>;
  /** idf за індексом терміна */
  idf: readonly number[];
  documentCount: number;
};

export function fitTfIdf(documents: string[]): TfIdfModel {
  const vocabulary = new Map<string, number>();
  const df: number[] = [];
  for (const doc of documents) {
    const seen = new Set<number>();
    for (const token of contentTokens(doc)) {
      let id = vocabulary.get(token);
      if (id === undefined) {
        id = vocabulary.size;
        vocabulary.set(token, id);
        df.push(0);
      }
      seen.add(id);
    }
    for (const id of seen) {
      df[id]! += 1;
    }
  }
  const m = documents.length;
  return {
    vocabulary,
    idf: df.map((d) => Math.log((1 + m) / (1 + d)) + 1),
    documentCount: m,
  };
}

export function transformTfIdf(model: TfIdfModel, text: string): SparseVector {
  const counts = new Map<number, number>();
  for (const token of contentTokens(text)) {
    const id = model.vocabulary.get(token);
    if (id !== undefined) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const weights = new Map<number, number>();
  let norm = 0;
  for (const [id, count] of counts) {
    const w = count * model.idf[id]!;
    weights.set(id, w);
    norm += w * w;
  }
  if (norm === 0) {
    return weights;
  }
  const length = Math.sqrt(norm);
  for (const [id, w] of weights) {
    weights.set(id, w / length);
  }
  return weights;
}

export function sparseCosine(a: SparseVector, b: SparseVector): number {
  if (a.size === 0 || b.size === 0) {
    return 0;
  }
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [id, w] of small) {
    const other = large.get(id);
    if (other !== undefined) {
      dot += w * other;
    }
  }
  return dot;
}

export const TFIDF_V1_CONFIG: SimilarityBackendConfig = {
  backend: "tfidf",
  version: 1,
  stopwords: STOPWORDS_ID,
  tokenizer: TOKENIZER_ID,
};

export const tfidfBackend: SimilarityBackend<SparseVector> = {
  id: "tfidf",
  version: 1,
  describe: () => ({ ...TFIDF_V1_CONFIG }),
  async prepare(reference: string[]): Promise<PreparedSpace<SparseVector>> {
    const model = fitTfIdf(reference);
    return {
      vectorize: async (texts) => texts.map((t) => transformTfIdf(model, t)),
      cosine: sparseCosine,
      isZero: (v) => v.size === 0,
    };
  },
};
