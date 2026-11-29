import mongoose, { Schema, model } from "mongoose";

/**
 * Зафіксована конфігурація експерименту (розділ 3). Результати не дублюються:
 * запуски — у GenerationRun (experiment.id), аналізи — у QualityAnalysis.
 */
const ExperimentSchema = new Schema(
  {
    experimentId: { type: String, required: true, unique: true },
    configSha256: { type: String, required: true },
    config: { type: Schema.Types.Mixed, required: true },
    /** configHash аналізу для кожного бекенду (tfidf@1, qwen3-embedding@1) */
    analysisConfigHashes: { type: Schema.Types.Mixed, required: true },
    /** Власник запусків */
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    appCommit: String,
  },
  { timestamps: true, minimize: false },
);

if (mongoose.models.Experiment) {
  delete mongoose.models.Experiment;
}

export const Experiment = model("Experiment", ExperimentSchema);
