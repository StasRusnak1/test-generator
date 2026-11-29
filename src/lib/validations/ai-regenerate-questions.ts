import { z } from "zod";

const questionTypeEnum = z.enum([
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
]);

const questionSnapshotSchema = z.object({
  id: z.string(),
  type: questionTypeEnum,
  text: z.string(),
  options: z.array(z.string()),
  correctAnswers: z.array(z.string()),
  explanation: z.string().optional(),
});

export const regenerateQuestionsRequestSchema = z
  .object({
    topic: z.string().min(1),
    description: z.string().max(6000).optional().default(""),
    difficulty: z.enum(["easy", "medium", "hard"]),
    questionTypes: z
      .array(questionTypeEnum)
      .min(1, "Обери хоча б один тип питань"),
    questionIndices: z
      .array(z.number().int().min(0))
      .min(1, "Обери хоча б одне питання")
      .max(25),
    questions: z.array(questionSnapshotSchema).min(1),
    documentText: z.string().max(150_000).optional(),
    /** Необов'язковий зв'язок із GenerationRun; нерядкові значення ігноруються, як і раніше */
    parentGenerationRunId: z.preprocess(
      (v) => (typeof v === "string" ? v : undefined),
      z.string().optional(),
    ),
  })
  .superRefine((val, ctx) => {
    const max = val.questions.length;
    const seen = new Set<number>();
    for (const i of val.questionIndices) {
      if (i < 0 || i >= max) {
        ctx.addIssue({
          code: "custom",
          message: `Індекс питання ${i + 1} поза діапазоном (1–${max})`,
          path: ["questionIndices"],
        });
        return;
      }
      if (seen.has(i)) {
        ctx.addIssue({
          code: "custom",
          message: "Індекси питань не повинні дублюватися",
          path: ["questionIndices"],
        });
        return;
      }
      seen.add(i);
    }
  });

export type RegenerateQuestionsRequest = z.infer<
  typeof regenerateQuestionsRequestSchema
>;
