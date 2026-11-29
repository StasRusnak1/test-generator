import { z } from "zod";

export const questionSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    "single_choice",
    "multiple_choice",
    "true_false",
    "short_answer",
  ]),
  text: z.string().min(1),
  options: z.array(z.string()).default([]),
  correctAnswers: z.array(z.string()).min(1),
  explanation: z.string().optional(),
});

export const createTestSchema = z.object({
  title: z.string().min(1, "Title is required"),
  topic: z.string().min(1, "Topic is required"),
  section: z.preprocess(
    (val) => {
      if (val === undefined || val === null) {
        return "";
      }
      return String(val).trim().slice(0, 200);
    },
    z.string().max(200),
  ),
  description: z.string().optional().default(""),
  difficulty: z.enum(["easy", "medium", "hard"]),
  questionTypes: z
    .array(z.string())
    .min(1, "At least one question type is required"),
  questionCount: z.number().int().min(1).max(50),
  questions: z
    .array(questionSchema)
    .min(1, "At least one question is required"),
  sourceType: z.enum(["ai", "manual"]).default("ai"),
});

export const updateTestSchema = createTestSchema.partial();

/**
 * Лише для POST /api/tests: необов'язковий зв'язок зі збереженою генерацією.
 * Нерядкові значення ігноруються (раніше невідомі ключі просто відкидалися).
 */
export const createTestRequestSchema = createTestSchema.extend({
  generationRunId: z.preprocess(
    (v) => (typeof v === "string" ? v : undefined),
    z.string().optional(),
  ),
});
