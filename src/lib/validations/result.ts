import { z } from "zod";

export const submitTestAnswersSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      selectedAnswers: z.array(z.string()),
    }),
  ),
  timeSpent: z.number().int().min(0).optional().default(0),
});
