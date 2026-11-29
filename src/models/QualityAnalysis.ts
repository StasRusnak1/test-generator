import mongoose, { Schema, model } from "mongoose";

/** Схема відповідає QualityAnalysisRecord (src/lib/quality/types.ts) */
const Mixed = Schema.Types.Mixed;

const QualityAnalysisSchema = new Schema(
  {
    generationRunId: {
      type: Schema.Types.ObjectId,
      ref: "GenerationRun",
      required: true,
    },
    analyzerVersion: { type: String, required: true },
    appCommit: String,
    config: { type: Mixed, required: true },
    configHash: { type: String, required: true },
    input: { type: Mixed, required: true },
    metrics: { type: Mixed, required: true },
    aggregate: { type: Mixed, required: true },
  },
  {
    timestamps: true,
    minimize: false,
  },
);

// Повторний аналіз з тією самою конфігурацією замінює попередній
QualityAnalysisSchema.index({ generationRunId: 1, configHash: 1 }, { unique: true });
QualityAnalysisSchema.index({ configHash: 1 });

if (mongoose.models.QualityAnalysis) {
  delete mongoose.models.QualityAnalysis;
}

export const QualityAnalysis = model("QualityAnalysis", QualityAnalysisSchema);
