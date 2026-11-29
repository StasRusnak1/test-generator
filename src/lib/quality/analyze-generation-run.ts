/**
 * Серверна точка входу аналізу якості: читає збережений GenerationRun,
 * обчислює метрики (без викликів LLM) і зберігає QualityAnalysis.
 */
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import {
  analyzeRunRecord,
  selectStoredJudgeEvidence,
  type AnalyzableRun,
} from "@/lib/quality/analyze-run";
import { DEFAULT_ANALYSIS_CONFIG } from "@/lib/quality/config";
import type { AnalysisConfig, QualityAnalysisRecord } from "@/lib/quality/types";
import { GenerationRun } from "@/models/GenerationRun";
import { QualityAnalysis } from "@/models/QualityAnalysis";

export type AnalyzeGenerationRunResult =
  | { status: "analyzed"; analysisId: string; record: QualityAnalysisRecord }
  | { status: "skipped"; reason: "infrastructure_failed" }
  | { status: "not_found" };

export async function analyzeGenerationRun(
  runId: string,
  config: AnalysisConfig = DEFAULT_ANALYSIS_CONFIG,
): Promise<AnalyzeGenerationRunResult> {
  if (!mongoose.Types.ObjectId.isValid(runId)) {
    return { status: "not_found" };
  }

  await connectToDatabase();
  const run = await GenerationRun.findById(runId).lean();
  if (!run) {
    return { status: "not_found" };
  }

  const analyzable: AnalyzableRun = {
    outcome: run.outcome,
    kind: run.kind,
    request: run.request,
    response: run.response,
    prompt: run.prompt,
    source: run.source,
    llm: run.llm,
  };

  // §6.4.6: докази судді незмінні для того самого GenerationRun і тієї самої секції config.distractors —
  // тож аналізи з різними семантичними бекендами (tfidf@1 / qwen3-embedding@1) ділять один набір доказів
  const previous = await QualityAnalysis.find(
    { generationRunId: run._id },
    { "config.distractors": 1, "metrics.distractors.details": 1, createdAt: 1 },
  )
    .sort({ createdAt: 1 })
    .lean();
  const result = await analyzeRunRecord(analyzable, config, {
    storedJudgeEvidence: selectStoredJudgeEvidence(previous, config.distractors),
  });
  if (result.status === "skipped") {
    return result;
  }

  const saved = await QualityAnalysis.findOneAndUpdate(
    { generationRunId: run._id, configHash: result.record.configHash },
    { $set: { ...result.record, generationRunId: run._id } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  ).lean();

  return {
    status: "analyzed",
    analysisId: String(saved?._id),
    record: result.record,
  };
}
