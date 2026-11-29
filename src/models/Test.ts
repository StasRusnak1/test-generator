import mongoose, { Schema, model } from "mongoose";

const QuestionSchema = new Schema({
  id: {
    type: String,
    required: true,
  },

  type: {
    type: String,
    enum: ["single_choice", "multiple_choice", "true_false", "short_answer"],
    required: true,
  },

  text: {
    type: String,
    required: true,
  },

  options: {
    type: [String],
    default: [],
  },

  correctAnswers: {
    type: [String],
    required: true,
  },

  explanation: {
    type: String,
  },
});

const TestSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
    },

    topic: {
      type: String,
      required: true,
    },

    section: {
      type: String,
      default: "",
    },

    description: {
      type: String,
    },

    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      required: true,
    },

    questionTypes: {
      type: [String],
      required: true,
    },

    questionCount: {
      type: Number,
      required: true,
    },

    questions: {
      type: [QuestionSchema],
      default: [],
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },

    sourceType: {
      type: String,
      enum: ["ai", "manual"],
      default: "ai",
    },

    /** Генерація, з якої збережено тест (лише для AI-чернеток) */
    generationRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GenerationRun",
    },
  },
  {
    timestamps: true,
  },
);

/**
 * У Next.js модель Mongoose кешується в `mongoose.models`. Після зміни схеми
 * (наприклад, додавання `section`) стара модель ігнорувала б нові поля в strict-режимі.
 */
if (mongoose.models.Test) {
  delete mongoose.models.Test;
}

export const Test = model("Test", TestSchema);
