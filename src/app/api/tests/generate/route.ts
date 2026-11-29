import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { generateTestWithCapture } from "@/lib/ai/generation-pipeline";
import { saveGenerationRun } from "@/lib/generation-runs/record-generation-run";
import { generateTestRequestSchema } from "@/lib/validations/ai-generate";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { ZodError } from "zod";

export async function POST(request: Request) {
  // Збережений запуск невдалої генерації — щоб UI міг показати його статус і аналіз
  let failedRun: { generationRunId: string; outcome: string } | undefined;

  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const body = await request.json();
    const params = generateTestRequestSchema.parse(body);

    const { outcome, record } = await generateTestWithCapture(params);
    const generationRunId = await saveGenerationRun(record, currentUser._id);

    if (!outcome.ok) {
      if (generationRunId) {
        failedRun = { generationRunId, outcome: record.outcome };
      }
      throw outcome.error;
    }

    return successResponse(
      generationRunId
        ? { ...outcome.value, generationRunId }
        : outcome.value,
    );
  } catch (error: unknown) {
    console.error("POST /api/tests/generate error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    const message =
      error instanceof Error ? error.message : "Не вдалося згенерувати тест";

    if (
      message.includes("OPENAI_API_KEY") ||
      message.includes("не налаштовано")
    ) {
      const hint = "Додай OPENAI_API_KEY у .env.local або встанови AI_PROVIDER=ollama";
      return errorResponse(`ШІ не налаштовано: ${hint}`, 503, failedRun);
    }

    return errorResponse(message, 422, failedRun);
  }
}
