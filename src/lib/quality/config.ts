import { DISTRACTOR_JUDGE_V1_CONFIG } from "@/lib/quality/distractors/judge-client";
import { QWEN3_EMBEDDING_V1_CONFIG } from "@/lib/quality/similarity/qwen3-embedding";
import { SIMILARITY_MAPPING_ID } from "@/lib/quality/similarity/similarity";
import { TFIDF_V1_CONFIG } from "@/lib/quality/similarity/tfidf";
import { SENTENCE_GREEDY_V1 } from "@/lib/quality/text/chunker";
import { QUESTION_REPRESENTATION } from "@/lib/quality/text/question-representation";
import { sha256 } from "@/lib/utils/hash";
import type { AnalysisConfig } from "@/lib/quality/types";

export const ANALYZER_VERSION = "quality-analysis@1";

export const DEFAULT_ANALYSIS_CONFIG: AnalysisConfig = {
  formatChecks: { id: "format-checks", version: 2 },
  representation: { ...QUESTION_REPRESENTATION },
  chunker: { ...SENTENCE_GREEDY_V1 },
  similarity: { ...TFIDF_V1_CONFIG },
  similarityMapping: SIMILARITY_MAPPING_ID,
  diversity: { topPairs: 3 },
  distractors: {
    id: "distractor-quality",
    version: 1,
    scope: "single_choice",
    componentWeights: { plausibility: 0.25, incorrectness: 0.25, distinctness: 0.25, language: 0.25 },
    plausibilityWeights: { question: 0.5, sourceChunk: 0.5 },
    embedding: { ...QWEN3_EMBEDDING_V1_CONFIG },
    judge: { ...DISTRACTOR_JUDGE_V1_CONFIG },
  },
  aggregation: {
    weights: { format: 0.25, relevance: 0.25, diversity: 0.25, distractors: 0.25 },
    missingPolicy: "strict",
  },
};

/** JSON з рекурсивно відсортованими ключами — незалежний від порядку полів */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function analysisConfigHash(config: AnalysisConfig): string {
  return sha256(canonicalJson(config));
}
