import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { buildExperimentSummary, type StoredExperimentDoc } from "@/lib/experiments/summary";
import type { StoredAnalysisDoc } from "@/lib/generation-runs/run-views";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { Experiment } from "@/models/Experiment";
import { GenerationRun } from "@/models/GenerationRun";
import { QualityAnalysis } from "@/models/QualityAnalysis";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

const METRIC_FIELDS = ["format", "relevance", "diversity", "distractors"].flatMap((m) => [
  `metrics.${m}.status`,
  `metrics.${m}.value`,
]);

export async function GET(_request: Request, context: RouteContext) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const { id } = await context.params;
    const experiment = await Experiment.findOne({ experimentId: id, userId: currentUser._id }).lean<StoredExperimentDoc>();

    if (!experiment) {
      return errorResponse("Експеримент не знайдено", 404);
    }

    const runs = await GenerationRun.find(
      { userId: currentUser._id, "experiment.id": id, "experiment.configSha256": experiment.configSha256 },
      { experiment: 1, outcome: 1, createdAt: 1 },
    ).lean();

    const analyses = await QualityAnalysis.find(
      {
        generationRunId: { $in: runs.map((r) => r._id) },
        configHash: { $in: Object.values(experiment.analysisConfigHashes) },
      },
      Object.fromEntries(
        [
          "generationRunId",
          "configHash",
          "aggregate",
          "metrics.distractors.details.judgeMatchesGeneratorModel",
          ...METRIC_FIELDS,
        ].map((f) => [f, 1]),
      ),
    ).lean<StoredAnalysisDoc[]>();

    return successResponse(buildExperimentSummary(experiment, runs, analyses));
  } catch (error) {
    console.error("GET /api/experiments/[id] error:", error);
    return errorResponse("Не вдалося отримати результати експерименту");
  }
}
