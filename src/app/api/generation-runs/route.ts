import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { toRunListItem, type StoredAnalysisDoc } from "@/lib/generation-runs/run-views";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { GenerationRun } from "@/models/GenerationRun";
import { QualityAnalysis } from "@/models/QualityAnalysis";

const LIST_LIMIT = 1000;

const METRIC_FIELDS = ["format", "relevance", "diversity", "distractors"].flatMap((m) => [
  `metrics.${m}.status`,
  `metrics.${m}.value`,
]);

export async function GET() {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    // Без важких полів (промпти, сирі відповіді, уривки) — список лише для огляду
    const runs = await GenerationRun.find(
      { userId: currentUser._id },
      {
        origin: 1,
        kind: 1,
        outcome: 1,
        experiment: 1,
        "request.mode": 1,
        "request.topic": 1,
        "request.questionCount": 1,
        "source.filename": 1,
        "llm.provider": 1,
        "llm.requestedModel": 1,
        "llm.resolvedModel": 1,
        "prompt.variantId": 1,
        "prompt.variantVersion": 1,
        savedTestId: 1,
        createdAt: 1,
      },
    )
      .sort({ createdAt: -1 })
      .limit(LIST_LIMIT)
      .lean();

    const analyses = await QualityAnalysis.find(
      { generationRunId: { $in: runs.map((r) => r._id) } },
      Object.fromEntries(
        ["generationRunId", "config.similarity", "aggregate", "createdAt", "updatedAt", ...METRIC_FIELDS].map((f) => [f, 1]),
      ),
    ).lean<StoredAnalysisDoc[]>();

    const byRun = new Map<string, StoredAnalysisDoc[]>();
    for (const a of analyses) {
      const key = String(a.generationRunId);
      byRun.set(key, [...(byRun.get(key) ?? []), a]);
    }

    return successResponse(runs.map((run) => toRunListItem(run, byRun.get(String(run._id)) ?? [])));
  } catch (error) {
    console.error("GET /api/generation-runs error:", error);
    return errorResponse("Не вдалося отримати запуски генерації");
  }
}
