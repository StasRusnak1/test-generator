import mongoose from "mongoose";
import { ZodError } from "zod";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { analysisConfigFor } from "@/lib/experiments/experiment-config";
import { toAnalysisView, type StoredAnalysisDoc } from "@/lib/generation-runs/run-views";
import { analyzeGenerationRun } from "@/lib/quality/analyze-generation-run";
import { analysisConfigHash } from "@/lib/quality/config";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { analyzeRunRequestSchema } from "@/lib/validations/quality-analysis";
import { GenerationRun } from "@/models/GenerationRun";
import { QualityAnalysis } from "@/models/QualityAnalysis";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

/**
 * Аналіз якості збереженого запуску одним бекендом. Наявний аналіз з тим самим configHash
 * повертається без перерахунку: збережені результати (зокрема експериментальні) не перезаписуються.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const { id } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse("Невірний ідентифікатор запуску", 400);
    }

    const { backend } = analyzeRunRequestSchema.parse(await request.json());

    const run = await GenerationRun.findOne({ _id: id, userId: currentUser._id }, { outcome: 1 }).lean();

    if (!run) {
      return errorResponse("Запуск генерації не знайдено", 404);
    }

    if (run.outcome === "infrastructure_failed") {
      return errorResponse("Аналіз не виконується для інфраструктурних збоїв", 409);
    }

    const config = analysisConfigFor(backend);
    const existing = await QualityAnalysis.findOne({
      generationRunId: run._id,
      configHash: analysisConfigHash(config),
    }).lean<StoredAnalysisDoc>();

    if (existing) {
      return successResponse(toAnalysisView(existing));
    }

    const result = await analyzeGenerationRun(id, config);

    if (result.status !== "analyzed") {
      return errorResponse("Аналіз не виконано", 409);
    }

    const saved = await QualityAnalysis.findById(result.analysisId).lean<StoredAnalysisDoc>();

    if (!saved) {
      return errorResponse("Аналіз не збережено");
    }

    return successResponse(toAnalysisView(saved));
  } catch (error) {
    console.error("POST /api/generation-runs/[id]/analyze error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    // Збої оцінювачів (Ollama недоступна, digest не збігається) — помилка аналізу, а не генерації
    const message = error instanceof Error ? error.message : String(error);
    return errorResponse(`Аналіз якості не вдався: ${message}`, 503);
  }
}
