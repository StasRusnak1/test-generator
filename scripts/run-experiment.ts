/**
 * Запуск експерименту розділу 3.
 *   npm run experiment:run -- experiments/chapter3.example.json [--dry-run]
 * Відновлюваний: повторний запуск з тією самою конфігурацією пропускає вже завершені умови
 * й лише доаналізовує їх (докази судді повторно використовуються, §6.4.6).
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { generateTestForExperiment } from "@/lib/ai/generation-pipeline";
import { resolveOllamaBaseUrl } from "@/lib/ai/ollama-completion";
import { connectToDatabase } from "@/lib/db/mongodb";
import {
  extensionFromFilename,
  extractTextFromUploadedFile,
  getExtractorInfo,
} from "@/lib/documents/extract-text-from-file";
import {
  DOCUMENT_TEXT_MAX_CHARS,
  prepareDocumentTextForAi,
} from "@/lib/documents/prepare-document-text-for-ai";
import {
  analysisConfigFor,
  effectiveSeed,
  expandConditions,
  experimentConfigSha256,
  parseExperimentConfig,
  type ExperimentConfig,
  type GeneratorConfig,
} from "@/lib/experiments/experiment-config";
import { runExperiment, type PreparedSource, type RunKey } from "@/lib/experiments/runner";
import { insertGenerationRun } from "@/lib/generation-runs/record-generation-run";
import { analyzeGenerationRun } from "@/lib/quality/analyze-generation-run";
import { analysisConfigHash } from "@/lib/quality/config";
import { Experiment } from "@/models/Experiment";
import { GenerationRun } from "@/models/GenerationRun";
import { User } from "@/models/User";

async function prepareSources(config: ExperimentConfig, configDir: string): Promise<PreparedSource[]> {
  const prepared: PreparedSource[] = [];
  for (const source of config.sources) {
    const filePath = path.resolve(configDir, source.file);
    const filename = path.basename(filePath);
    const extension = extensionFromFilename(filename);
    if (!extension) {
      throw new Error(`Source ${source.id}: only .pdf, .docx and .txt are supported (${filename})`);
    }
    // Той самий шлях обробки, що й у маршруті generate-from-file
    const extracted = await extractTextFromUploadedFile(await readFile(filePath), filename);
    const { text, wasTruncated } = prepareDocumentTextForAi(extracted);
    if (wasTruncated) {
      throw new Error(`Source ${source.id}: text exceeds ${DOCUMENT_TEXT_MAX_CHARS} characters after cleaning`);
    }
    if (text.length < 50) {
      throw new Error(`Source ${source.id}: too little text (${text.length} characters)`);
    }
    prepared.push({
      sourceId: source.id,
      documentText: text,
      file: { filename, extension, extractor: getExtractorInfo(extension) },
    });
  }
  return prepared;
}

/** D22: модель Ollama-генератора має збігатися із зафіксованим digest */
async function verifyOllamaGenerator(generator: GeneratorConfig): Promise<void> {
  const baseUrl = generator.baseUrl?.replace(/\/$/, "") || resolveOllamaBaseUrl();
  const res = await fetch(`${baseUrl}/api/tags`);
  if (!res.ok) {
    throw new Error(`Generator ${generator.id}: GET /api/tags failed with HTTP ${res.status}`);
  }
  const tags = (await res.json()) as { models?: { name?: string; model?: string; digest?: string }[] };
  const entry = tags.models?.find((m) => m.name === generator.model || m.model === generator.model);
  const observed = entry?.digest?.replace(/^sha256:/i, "").toLowerCase();
  const expected = generator.modelDigest?.replace(/^sha256:/i, "").toLowerCase();
  if (!observed || observed !== expected) {
    throw new Error(`Generator ${generator.id}: installed ${generator.model} digest ${observed ?? "missing"} ≠ configured ${expected}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const configPath = args.find((a) => !a.startsWith("--"));
  if (!configPath) {
    throw new Error("Usage: npm run experiment:run -- <config.json> [--dry-run]");
  }
  const dryRun = args.includes("--dry-run");
  const absolute = path.resolve(configPath);
  const config = parseExperimentConfig(JSON.parse(await readFile(absolute, "utf8")));
  const configSha256 = experimentConfigSha256(config);
  const sources = await prepareSources(config, path.dirname(absolute));
  const conditions = expandConditions(config);

  console.log(`Experiment ${config.id} (${configSha256.slice(0, 12)}…)`);
  console.log(`  ${conditions.length} conditions × ${config.repeats} repeats = ${conditions.length * config.repeats} generations`);
  const g = config.generation;
  console.log(`  ${g.questionCount} questions [${g.questionTypes.join(", ")}], ${g.difficulty}, temperature ${g.temperature}, maxTokens ${g.maxTokens}`);
  console.log(`  seeds by repeatIndex: ${Array.from({ length: config.repeats }, (_, r) => `${r}→${effectiveSeed(config, r) ?? "none"}`).join(", ")}`);
  for (const gen of config.generators) {
    console.log(`  generator ${gen.id}: ${gen.provider} ${gen.model}${gen.modelDigest ? ` @${gen.modelDigest}` : ""}${gen.numCtx ? `, num_ctx ${gen.numCtx}` : ""}`);
  }
  console.log(`  prompt variants: ${config.promptVariants.join(", ")}`);
  for (const s of sources) {
    console.log(`  source ${s.sourceId}: ${s.documentText.length} chars, prompt excerpt ≤ ${g.excerptMaxChars}`);
  }
  if (dryRun) {
    return;
  }

  await connectToDatabase();
  try {
    const owner = await User.findOne({ email: config.ownerEmail.toLowerCase() }, { _id: 1 }).lean();
    if (!owner) {
      throw new Error(`Owner ${config.ownerEmail} not found`);
    }

    const analysisConfigHashes = Object.fromEntries(
      config.analysis.backends.map((b) => [b, analysisConfigHash(analysisConfigFor(b))]),
    );
    const existing = await Experiment.findOne({ experimentId: config.id }).lean();
    if (existing) {
      if (existing.configSha256 !== configSha256) {
        throw new Error(`Experiment ${config.id} already exists with a different configuration; use a new id`);
      }
      if (JSON.stringify(existing.analysisConfigHashes) !== JSON.stringify(analysisConfigHashes)) {
        throw new Error(`Experiment ${config.id}: the analysis configuration changed since it started; use a new experiment id`);
      }
    } else {
      await Experiment.create({
        experimentId: config.id,
        configSha256,
        config,
        analysisConfigHashes,
        userId: owner._id,
        ...(process.env.APP_COMMIT?.trim() ? { appCommit: process.env.APP_COMMIT.trim() } : {}),
      });
    }

    for (const generator of config.generators.filter((g) => g.provider === "ollama")) {
      await verifyOllamaGenerator(generator);
    }

    const keyFilter = (key: RunKey) => ({
      "experiment.id": key.experimentId,
      "experiment.configSha256": key.configSha256,
      "experiment.conditionId": key.conditionId,
      "experiment.repeatIndex": key.repeatIndex,
    });

    const report = await runExperiment(config, configSha256, sources, {
      generate: generateTestForExperiment,
      saveRun: (record) => insertGenerationRun(record, owner._id),
      async findCompletedRun(key) {
        const run = await GenerationRun.findOne(
          { ...keyFilter(key), outcome: { $ne: "infrastructure_failed" } },
          { _id: 1, outcome: 1, "experiment.attempt": 1 },
        )
          .sort({ createdAt: 1 })
          .lean();
        return run ? { runId: String(run._id), outcome: run.outcome, attempt: run.experiment?.attempt ?? 1 } : null;
      },
      countAttempts: (key) => GenerationRun.countDocuments(keyFilter(key)),
      async analyze(runId, _backend, analysisConfig) {
        const result = await analyzeGenerationRun(runId, analysisConfig);
        return result.status === "analyzed" ? { status: "analyzed", analysisId: result.analysisId } : { status: result.status };
      },
      log: (line) => console.log(line),
    });

    const outDir = path.resolve("experiments", "reports");
    await mkdir(outDir, { recursive: true });
    const reportPath = path.join(outDir, `${config.id}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    console.log("Counts:", report.counts);
    console.log(`Run report: ${reportPath}`);
    console.log(`Export: npm run experiment:export -- ${config.id}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
