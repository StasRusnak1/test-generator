/**
 * Експорт експерименту: CSV-зведення для розділу 3 і повний JSON.
 *   npm run experiment:export -- <experimentId> [--out experiments/exports]
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import {
  buildExportJson,
  buildExportRows,
  rowsToCsv,
  type ExperimentExportInput,
  type StoredAnalysis,
  type StoredRun,
} from "@/lib/experiments/export";
import { Experiment } from "@/models/Experiment";
import { GenerationRun } from "@/models/GenerationRun";
import { QualityAnalysis } from "@/models/QualityAnalysis";

async function main() {
  const args = process.argv.slice(2);
  const experimentId = args.find((a) => !a.startsWith("--"));
  if (!experimentId) {
    throw new Error("Usage: npm run experiment:export -- <experimentId> [--out <dir>]");
  }
  const outIndex = args.indexOf("--out");
  const outDir = path.resolve(outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1]! : path.join("experiments", "exports"));

  await connectToDatabase();
  try {
    const experiment = await Experiment.findOne({ experimentId }).lean();
    if (!experiment) {
      throw new Error(`Experiment ${experimentId} not found`);
    }
    const runs = (await GenerationRun.find({
      "experiment.id": experimentId,
      "experiment.configSha256": experiment.configSha256,
    }).lean()) as unknown as StoredRun[];
    const hashes = Object.values(experiment.analysisConfigHashes as Record<string, string>);
    const analyses = (await QualityAnalysis.find({
      generationRunId: { $in: runs.map((r) => String(r._id)) },
      configHash: { $in: hashes },
    }).lean()) as unknown as StoredAnalysis[];

    const input: ExperimentExportInput = {
      experimentId,
      configSha256: experiment.configSha256,
      config: experiment.config,
      analysisConfigHashes: experiment.analysisConfigHashes,
      runs,
      analyses,
    };
    const rows = buildExportRows(input);
    await mkdir(outDir, { recursive: true });
    const csvPath = path.join(outDir, `${experimentId}.csv`);
    const jsonPath = path.join(outDir, `${experimentId}.json`);
    await writeFile(csvPath, rowsToCsv(rows), "utf8");
    await writeFile(jsonPath, JSON.stringify(buildExportJson(input, new Date().toISOString()), null, 2), "utf8");
    console.log(`${runs.length} runs, ${analyses.length} analyses, ${rows.length} CSV rows`);
    console.log(`CSV:  ${csvPath}`);
    console.log(`JSON: ${jsonPath}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
