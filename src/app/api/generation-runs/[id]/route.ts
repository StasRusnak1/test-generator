import mongoose from "mongoose";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { toRunDetail, type StoredAnalysisDoc } from "@/lib/generation-runs/run-views";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { GenerationRun } from "@/models/GenerationRun";
import { QualityAnalysis } from "@/models/QualityAnalysis";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const { id } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse("Невірний ідентифікатор запуску", 400);
    }

    const run = await GenerationRun.findOne({ _id: id, userId: currentUser._id }).lean();

    if (!run) {
      return errorResponse("Запуск генерації не знайдено", 404);
    }

    const analyses = await QualityAnalysis.find({ generationRunId: run._id }).lean<StoredAnalysisDoc[]>();

    return successResponse(toRunDetail(run, analyses));
  } catch (error) {
    console.error("GET /api/generation-runs/[id] error:", error);
    return errorResponse("Не вдалося отримати запуск генерації");
  }
}
