/**
 * distractor-quality@1 (docs/quality-analysis.md §6.4): S_distractors для питань single_choice.
 * Правдоподібність і відмінність — qwen3-embedding@1; некоректність і мова — distractor-judge@1.
 */
import { parseJudgeOutput, buildJudgeMessages, type JudgeVerdict } from "@/lib/quality/distractors/judge-prompt";
import type { JudgeClient } from "@/lib/quality/distractors/judge-client";
import { clamp01, type SimilarityBackend } from "@/lib/quality/similarity/similarity";
import type { Chunk } from "@/lib/quality/text/chunker";
import { representQuestion } from "@/lib/quality/text/question-representation";
import type {
  DistractorDetails,
  DistractorNotAnalyzableReason,
  DistractorQuestionResult,
  DistractorsConfig,
  JudgeEvidence,
  MetricResult,
  SimilarityPair,
} from "@/lib/quality/types";
import { sha256 } from "@/lib/utils/hash";

export const DISTRACTOR_ALGORITHM = { id: "distractor-quality", version: 1 } as const;

export type DistractorInputs = {
  failedGeneration: boolean;
  /** Сирий масив questions (без змін) */
  items: unknown[];
  requestedCount: number;
  chunks: Chunk[] | null;
  /** llm.resolvedModel, інакше llm.requestedModel */
  generatorModel: string | null;
};

export type DistractorDeps<V> = {
  embedding: SimilarityBackend<V>;
  judge: JudgeClient;
  /** Збережені докази судді для того самого GenerationRun + configHash (за questionIndex) */
  storedEvidence: ReadonlyMap<number, JudgeEvidence>;
  /** Діагностика моделі судді зі збереженого аналізу (коли всі докази повторно використано) */
  storedJudgeRuntime?: Record<string, string>;
};

type Candidate = {
  questionIndex: number;
  question: string;
  correct: { index: number; text: string };
  distractors: { index: number; text: string }[];
};

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

/** Нормалізація тексту варіанта для аналізу: trim + стиснення внутрішніх пробілів */
export function normalizeOption(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function mean(values: number[]): number {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/** Q2–Q5 (§6.4.1): структурна придатність питання */
export function structuralCandidate(
  item: unknown,
  questionIndex: number,
): Candidate | { questionIndex: number; reason: DistractorNotAnalyzableReason } {
  if (!isObject(item) || item.type !== "single_choice") {
    return { questionIndex, reason: "not_single_choice" };
  }
  const question = representQuestion(item);
  if (question === null) {
    return { questionIndex, reason: "no_question_text" };
  }
  const { options, correctAnswers } = item;
  // Q4: точно як F18
  if (
    !isStringArray(options) ||
    !isStringArray(correctAnswers) ||
    correctAnswers.length !== 1 ||
    !options.includes(correctAnswers[0]!)
  ) {
    return { questionIndex, reason: "invalid_correct_answer" };
  }
  const correctIndex = options.indexOf(correctAnswers[0]!);
  const correctText = normalizeOption(options[correctIndex]!);
  const distractors = options
    .map((o, index) => ({ index, text: normalizeOption(o) }))
    .filter((d) => d.index !== correctIndex && d.text.length > 0 && d.text !== correctText);
  if (distractors.length < 2) {
    return { questionIndex, reason: "fewer_than_two_distractors" };
  }
  return {
    questionIndex,
    question,
    correct: { index: correctIndex, text: correctText },
    distractors,
  };
}

function pair(raw: number): SimilarityPair {
  return { raw, sim01: clamp01(raw) };
}

export async function computeDistractorMetric<V>(
  inputs: DistractorInputs,
  config: DistractorsConfig,
  deps: DistractorDeps<V>,
): Promise<MetricResult<DistractorDetails>> {
  const started = Date.now();
  const algorithm = { ...DISTRACTOR_ALGORITHM };
  if (inputs.failedGeneration) {
    return { metric: "distractors", status: "not_applicable", value: null, algorithm, reason: "generation_failed" };
  }

  const judgeMatchesGeneratorModel =
    inputs.generatorModel !== null &&
    inputs.generatorModel.toLowerCase() === config.judge.model.toLowerCase();
  const notAnalyzable: DistractorDetails["notAnalyzable"] = [];
  const candidates: Candidate[] = [];
  inputs.items.slice(0, Math.max(0, inputs.requestedCount)).forEach((item, index) => {
    const c = structuralCandidate(item, index);
    if ("reason" in c) {
      notAnalyzable.push(c);
    } else {
      candidates.push(c);
    }
  });

  const baseDetails = (): DistractorDetails => ({
    eligibleQuestionCount: 0,
    analyzedQuestionCount: 0,
    notAnalyzable,
    judgeInvalidQuestions: [],
    judgeMatchesGeneratorModel,
    generatorModel: inputs.generatorModel,
    embedding: { ...config.embedding },
    judge: { ...config.judge },
    perQuestion: [],
  });
  const notApplicable = (details: DistractorDetails): MetricResult<DistractorDetails> => ({
    metric: "distractors",
    status: "not_applicable",
    value: null,
    algorithm,
    reason: "no_analyzable_questions",
    details,
    durationMs: Date.now() - started,
  });

  // Q6: без чанків уривка найкращого джерельного чанка немає
  if (candidates.length > 0 && (!inputs.chunks || inputs.chunks.length === 0)) {
    for (const c of candidates) {
      notAnalyzable.push({ questionIndex: c.questionIndex, reason: "no_source_chunks" });
    }
    candidates.length = 0;
  }
  if (candidates.length === 0) {
    notAnalyzable.sort((a, b) => a.questionIndex - b.questionIndex);
    return notApplicable(baseDetails());
  }

  const chunks = inputs.chunks!;
  const space = await deps.embedding.prepare(chunks.map((c) => c.text));
  const [chunkVectors, questionVectors, distractorVectors] = await Promise.all([
    space.vectorize(chunks.map((c) => c.text)),
    space.vectorize(candidates.map((c) => c.question)),
    space.vectorize(candidates.flatMap((c) => c.distractors.map((d) => d.text))),
  ]);

  // §6.4.2: найкращий чанк за qwen3-embedding@1, нічия — менший індекс, null — подібність 0 до всіх
  type Eligible = Candidate & {
    best: { index: number } & SimilarityPair;
    bestVector: V;
    questionVector: V;
    distractorVectors: V[];
  };
  const eligible: Eligible[] = [];
  let offset = 0;
  candidates.forEach((c, ci) => {
    const qv = questionVectors[ci]!;
    const dvs = distractorVectors.slice(offset, offset + c.distractors.length);
    offset += c.distractors.length;
    let best = -1;
    let bestRaw = 0;
    let bestSim = 0;
    chunkVectors.forEach((cv, j) => {
      const raw = space.cosine(qv, cv);
      const sim = clamp01(raw);
      if (best === -1 || sim > bestSim) {
        best = j;
        bestRaw = raw;
        bestSim = sim;
      }
    });
    if (best === -1 || bestSim === 0) {
      notAnalyzable.push({ questionIndex: c.questionIndex, reason: "no_best_source_chunk" });
      return;
    }
    eligible.push({
      ...c,
      best: { index: chunks[best]!.index, raw: bestRaw, sim01: bestSim },
      bestVector: chunkVectors[best]!,
      questionVector: qv,
      distractorVectors: dvs,
    });
  });
  notAnalyzable.sort((a, b) => a.questionIndex - b.questionIndex);
  if (eligible.length === 0) {
    return notApplicable(baseDetails());
  }

  // Суддя: незмінні докази для того самого configHash; digest перевіряється лише перед реальним викликом
  let judgeRuntime: Record<string, string> | undefined;
  const perQuestion: DistractorQuestionResult[] = [];
  for (const e of eligible) {
    const messages = buildJudgeMessages({
      question: e.question,
      correct: e.correct,
      distractors: e.distractors,
      sourceChunk: chunks.find((c) => c.index === e.best.index)!.text,
    });
    const requestSha256 = sha256(JSON.stringify(messages));
    const expectedIndices = e.distractors.map((d) => d.index);

    let evidence: JudgeEvidence;
    const stored = deps.storedEvidence.get(e.questionIndex);
    if (stored) {
      if (stored.requestSha256 !== requestSha256) {
        throw new Error(
          `distractor-judge@1: stored judge evidence for question ${e.questionIndex} was produced for a different request under the same configHash`,
        );
      }
      evidence = { ...stored, reused: true };
    } else {
      judgeRuntime ??= await deps.judge.verify();
      const response = await deps.judge.judge(messages);
      const parsed = parseJudgeOutput(response.rawResponse, expectedIndices);
      evidence = {
        requestSha256,
        rawResponse: response.rawResponse,
        parsed: parsed.parsed,
        valid: parsed.valid,
        diagnostics: parsed.diagnostics,
        ...(response.doneReason !== undefined ? { doneReason: response.doneReason } : {}),
        ...(response.usage ? { usage: response.usage } : {}),
        latencyMs: response.latencyMs,
        reused: false,
      };
    }

    const verdicts = new Map<number, JudgeVerdict>(
      evidence.valid
        ? (evidence.parsed as { distractors: JudgeVerdict[] }).distractors.map((v) => [v.index, v])
        : [],
    );

    const distractors = e.distractors.map((d, k) => {
      const simQuestion = pair(space.cosine(e.distractorVectors[k]!, e.questionVector));
      const simChunk = pair(space.cosine(e.distractorVectors[k]!, e.bestVector));
      const verdict = verdicts.get(d.index);
      return {
        index: d.index,
        simQuestion,
        simChunk,
        plausibility:
          config.plausibilityWeights.question * simQuestion.sim01 +
          config.plausibilityWeights.sourceChunk * simChunk.sim01,
        validIncorrect: verdict ? verdict.validIncorrect : null,
        languageOk: verdict ? verdict.languageOk : null,
      };
    });
    const pairs: DistractorQuestionResult["pairs"] = [];
    for (let i = 0; i < e.distractors.length; i++) {
      for (let j = i + 1; j < e.distractors.length; j++) {
        pairs.push({
          i: e.distractors[i]!.index,
          j: e.distractors[j]!.index,
          ...pair(space.cosine(e.distractorVectors[i]!, e.distractorVectors[j]!)),
        });
      }
    }

    let components: DistractorQuestionResult["components"] = null;
    let score: number | null = null;
    if (evidence.valid) {
      const w = config.componentWeights;
      components = {
        plausibility: mean(distractors.map((d) => d.plausibility)),
        incorrectness: mean(distractors.map((d) => (d.validIncorrect ? 1 : 0))),
        distinctness: 1 - mean(pairs.map((p) => p.sim01)),
        language: mean(distractors.map((d) => (d.languageOk ? 1 : 0))),
      };
      score =
        w.plausibility * components.plausibility +
        w.incorrectness * components.incorrectness +
        w.distinctness * components.distinctness +
        w.language * components.language;
    }

    perQuestion.push({
      questionIndex: e.questionIndex,
      status: evidence.valid ? "analyzed" : "judge_invalid_output",
      correctOptionIndex: e.correct.index,
      distractorOptionIndices: expectedIndices,
      bestChunk: e.best,
      distractors,
      pairs,
      judge: evidence,
      components,
      score,
    });
  }

  const judgeInvalidQuestions = perQuestion
    .filter((q) => q.status === "judge_invalid_output")
    .map((q) => q.questionIndex);
  const analyzed = perQuestion.filter((q) => q.score !== null);
  const details: DistractorDetails = {
    ...baseDetails(),
    eligibleQuestionCount: eligible.length,
    analyzedQuestionCount: analyzed.length,
    judgeInvalidQuestions,
    ...(space.metadata ? { embeddingRuntime: { ...space.metadata } } : {}),
    ...((judgeRuntime ?? deps.storedJudgeRuntime)
      ? { judgeRuntime: judgeRuntime ?? deps.storedJudgeRuntime }
      : {}),
    perQuestion,
  };

  // §6.4.5: непридатний вихід судді → помилка метрики, без значення з решти питань
  if (judgeInvalidQuestions.length > 0) {
    return {
      metric: "distractors",
      status: "error",
      value: null,
      algorithm,
      reason: "judge_invalid_output",
      details,
      durationMs: Date.now() - started,
    };
  }
  return {
    metric: "distractors",
    status: "ok",
    value: mean(analyzed.map((q) => q.score!)),
    algorithm,
    details,
    durationMs: Date.now() - started,
  };
}
