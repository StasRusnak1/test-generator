import { z } from "zod";

const questionTypeEnum = z.enum([
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
]);

export const generateTestRequestSchema = z.object({
  topic: z.string().min(1, "Вкажи тему"),
  description: z.string().max(6000).optional().default(""),
  difficulty: z.enum(["easy", "medium", "hard"]),
  questionCount: z.number().int().min(1).max(50),
  questionTypes: z
    .array(questionTypeEnum)
    .min(1, "Обери хоча б один тип питань"),
  documentText: z.string().max(150_000).optional(),
});

export type GenerateTestRequest = z.infer<typeof generateTestRequestSchema>;
