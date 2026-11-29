import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { regenerateQuestionsWithCapture } from "@/lib/ai/generation-pipeline";
import {
  findOwnedGenerationRunId,
  saveGenerationRun,
} from "@/lib/generation-runs/record-generation-run";
import { regenerateQuestionsRequestSchema } from "@/lib/validations/ai-regenerate-questions";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import type { Question, QuestionType } from "@/types/test";
import { ZodError } from "zod";

export async function POST(request: Request) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const body = await request.json();
    const input = regenerateQuestionsRequestSchema.parse(body);

    const sortedIndices = [...new Set(input.questionIndices)].sort(
      (a, b) => a - b,
    );

    const allQuestions = input.questions as Question[];

    const parentRunId = await findOwnedGenerationRunId(
      input.parentGenerationRunId,
      currentUser._id,
    );

    const { outcome, record } = await regenerateQuestionsWithCapture(
      {
        topic: input.topic,
        description: input.description,
        difficulty: input.difficulty,
        questionTypes: input.questionTypes as QuestionType[],
        sortedIndices0: sortedIndices,
        allQuestions,
        documentText: input.documentText,
      },
      parentRunId?.toString(),
    );
    await saveGenerationRun(record, currentUser._id);

    if (!outcome.ok) {
      throw outcome.error;
    }

    return successResponse({ questions: outcome.value });
  } catch (error: unknown) {
    console.error("POST /api/tests/regenerate-questions error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    const message =
      error instanceof Error ? error.message : "Не вдалося перегенерувати";

    if (
      message.includes("OPENAI_API_KEY") ||
      message.includes("не налаштовано")
    ) {
      const hint = "Додай OPENAI_API_KEY у .env.local або встанови AI_PROVIDER=ollama";
      return errorResponse(`ШІ не налаштовано: ${hint}`, 503);
    }

    return errorResponse(message, 422);
  }
}
