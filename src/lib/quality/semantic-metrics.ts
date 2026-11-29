/**
 * S_relevance та S_diversity (docs/quality-analysis.md §6.2, §6.3) над спільним простором
 * подібності, навченим на чанках уривка. Чиста логіка; бекенд передається параметром.
 */
import {
  crossSimilarity,
  pairwiseSimilarity,
  type SimilarityBackend,
} from "@/lib/quality/similarity/similarity";
import type { Chunk } from "@/lib/quality/text/chunker";
import type { AnalyzableQuestion } from "@/lib/quality/text/question-representation";
import type {
  AnalysisConfig,
  DiversityDetails,
  MetricResult,
  RelevanceDetails,
} from "@/lib/quality/types";

export const RELEVANCE_ALGORITHM = { id: "max-chunk-similarity", version: 1 } as const;
export const DIVERSITY_ALGORITHM = { id: "one-minus-mean-pairwise", version: 1 } as const;

export type SemanticInputs = {
  /** S1: немає придатного JSON-об'єкта */
  failedGeneration: boolean;
  /** Аналізовані питання в межах перших N позицій (D27) */
  questions: AnalyzableQuestion[];
  /** Чанки source.excerpt.text; null — уривка немає (генерація лише за темою) */
  chunks: Chunk[] | null;
};

type SemanticResults = {
  relevance: MetricResult<RelevanceDetails>;
  diversity: MetricResult<DiversityDetails>;
};

function notApplicable<D>(
  metric: "relevance" | "diversity",
  algorithm: { id: string; version: number },
  reason: string,
): MetricResult<D> {
  return { metric, status: "not_applicable", value: null, algorithm: { ...algorithm }, reason };
}

function mean(values: number[]): number {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

export async function computeSemanticMetrics<V>(
  inputs: SemanticInputs,
  backend: SimilarityBackend<V>,
  config: AnalysisConfig,
): Promise<SemanticResults> {
  const { failedGeneration, questions, chunks } = inputs;

  const sourceReason = failedGeneration
    ? "generation_failed"
    : chunks === null
      ? "no_source_excerpt"
      : chunks.length === 0
        ? "no_source_chunks"
        : questions.length === 0
          ? "no_analyzable_questions"
          : null;

  if (sourceReason !== null || chunks === null) {
    const reason = sourceReason ?? "no_source_excerpt";
    return {
      relevance: notApplicable("relevance", RELEVANCE_ALGORITHM, reason),
      // tfidf@1: простір подібності навчається на чанках, тому без них різноманітність не визначена
      diversity: notApplicable("diversity", DIVERSITY_ALGORITHM, reason),
    };
  }

  const started = Date.now();
  const similarity = backend.describe();
  const space = await backend.prepare(chunks.map((c) => c.text));
  const texts = questions.map((q) => q.text);

  const cross = await crossSimilarity(space, texts, chunks.map((c) => c.text));
  const perQuestion = questions.map((q, qi) => {
    const row = cross.matrix[qi]!;
    let best = 0;
    for (let j = 1; j < row.length; j++) {
      if (row[j]!.similarity01 > row[best]!.similarity01) {
        best = j;
      }
    }
    const scored = row[best]!;
    return {
      questionIndex: q.index,
      bestChunkIndex: scored.similarity01 > 0 ? chunks[best]!.index : null,
      rawSimilarity: scored.rawSimilarity,
      similarity01: scored.similarity01,
    };
  });
  const zeroVectorQuestions = cross.zeroQueries.map((qi) => questions[qi]!.index);
  const relevanceMs = Date.now() - started;
  const runtime = () => (space.metadata ? { runtime: { ...space.metadata } } : {});

  const relevance: MetricResult<RelevanceDetails> = {
    metric: "relevance",
    status: "ok",
    value: mean(perQuestion.map((p) => p.similarity01)),
    algorithm: { ...RELEVANCE_ALGORITHM },
    details: {
      similarity,
      ...runtime(),
      chunks: chunks.map((c) => ({
        index: c.index,
        start: c.start,
        end: c.end,
        chars: c.end - c.start,
      })),
      perQuestion,
      zeroVectorQuestions,
    },
    durationMs: relevanceMs,
  };

  if (questions.length < 2) {
    return {
      relevance,
      diversity: notApplicable("diversity", DIVERSITY_ALGORITHM, "fewer_than_two_analyzable_questions"),
    };
  }

  const diversityStarted = Date.now();
  const pairwise = await pairwiseSimilarity(space, texts);
  const pairs = pairwise.pairs.map((p) => ({
    i: questions[p.i]!.index,
    j: questions[p.j]!.index,
    rawSimilarity: p.rawSimilarity,
    similarity01: p.similarity01,
  }));
  const meanSimilarity01 = mean(pairs.map((p) => p.similarity01));
  const topPairs = [...pairs]
    .sort((a, b) => b.rawSimilarity - a.rawSimilarity || a.i - b.i || a.j - b.j)
    .slice(0, config.diversity.topPairs);

  return {
    relevance,
    diversity: {
      metric: "diversity",
      status: "ok",
      value: 1 - meanSimilarity01,
      algorithm: { ...DIVERSITY_ALGORITHM },
      details: {
        similarity,
        ...runtime(),
        pairCount: pairs.length,
        meanRawSimilarity: mean(pairs.map((p) => p.rawSimilarity)),
        meanSimilarity01,
        topPairs,
        zeroVectorQuestions: pairwise.zeroVectors.map((qi) => questions[qi]!.index),
      },
      durationMs: Date.now() - diversityStarted,
    },
  };
}
