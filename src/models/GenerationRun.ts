import mongoose, { Schema, model } from "mongoose";

/** Схема відповідає GenerationRunRecord (src/lib/generation-runs/generation-run-record.ts) */
const Mixed = Schema.Types.Mixed;

const GenerationRunSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    pipelineVersion: { type: String, required: true },
    appCommit: String,

    origin: { type: String, enum: ["app", "experiment"], required: true },
    kind: { type: String, enum: ["full", "regenerate"], required: true },
    parentRunId: { type: Schema.Types.ObjectId, ref: "GenerationRun" },
    experiment: {
      type: new Schema(
        {
          id: String,
          configSha256: String,
          conditionId: String,
          generatorId: String,
          promptVariant: String,
          sourceId: String,
          repeatIndex: Number,
          attempt: Number,
          labels: [String],
        },
        { _id: false },
      ),
      default: undefined,
    },

    request: { type: Mixed, required: true },
    source: { type: Mixed, default: undefined },
    llm: { type: Mixed, required: true },
    prompt: { type: Mixed, required: true },
    response: { type: Mixed, required: true },
    parse: { type: Mixed, required: true },
    normalization: { type: Mixed, required: true },

    outcome: {
      type: String,
      enum: [
        "succeeded",
        "normalization_failed",
        "generation_failed",
        "infrastructure_failed",
      ],
      required: true,
    },
    /** Перший (канонічний) збережений тест; інші — через Test.generationRunId */
    savedTestId: { type: Schema.Types.ObjectId, ref: "Test" },
  },
  {
    timestamps: true,
    // Зберігати сирі дані моделі як є, включно з порожніми об'єктами
    minimize: false,
  },
);

GenerationRunSchema.index({ userId: 1, createdAt: -1 });
GenerationRunSchema.index({ "experiment.id": 1, "experiment.repeatIndex": 1 });
GenerationRunSchema.index({ "experiment.id": 1, "experiment.conditionId": 1, "experiment.repeatIndex": 1 });
GenerationRunSchema.index({ savedTestId: 1 });

if (mongoose.models.GenerationRun) {
  delete mongoose.models.GenerationRun;
}

export const GenerationRun = model("GenerationRun", GenerationRunSchema);
