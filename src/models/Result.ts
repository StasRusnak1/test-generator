import mongoose, { Schema, model, models } from "mongoose";

const AnswerSchema = new Schema({
  questionId: {
    type: String,
    required: true,
  },

  selectedAnswers: {
    type: [String],
    default: [],
  },

  isCorrect: {
    type: Boolean,
    required: true,
  },
});

const ResultSchema = new Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    testId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Test",
      required: true,
    },

    answers: {
      type: [AnswerSchema],
      default: [],
    },

    score: {
      type: Number,
      required: true,
    },

    totalQuestions: {
      type: Number,
      required: true,
    },

    percentage: {
      type: Number,
      required: true,
    },

    timeSpent: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

export const Result = models.Result || model("Result", ResultSchema);
