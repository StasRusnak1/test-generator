import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { expandConditions, parseExperimentConfig } from "@/lib/experiments/experiment-config";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { Experiment } from "@/models/Experiment";
import { GenerationRun } from "@/models/GenerationRun";
import type { ExperimentListItem } from "@/types/quality";

export async function GET() {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const experiments = await Experiment.find({ userId: currentUser._id }).sort({ createdAt: -1 }).lean();

    // Завершений слот = (умова, повтор) з хоча б одним запуском без інфраструктурного збою
    const completed = await GenerationRun.aggregate<{ _id: string; slots: number }>([
      {
        $match: {
          userId: currentUser._id,
          "experiment.id": { $in: experiments.map((e) => e.experimentId) },
          outcome: { $ne: "infrastructure_failed" },
        },
      },
      {
        $group: {
          _id: { id: "$experiment.id", c: "$experiment.conditionId", r: "$experiment.repeatIndex" },
        },
      },
      { $group: { _id: "$_id.id", slots: { $sum: 1 } } },
    ]);
    const completedById = new Map(completed.map((c) => [c._id, c.slots]));

    const items: ExperimentListItem[] = experiments.map((e) => {
      const config = parseExperimentConfig(e.config);
      return {
        experimentId: e.experimentId,
        description: config.description,
        createdAt: new Date(e.createdAt).toISOString(),
        planned: expandConditions(config).length * config.repeats,
        completed: completedById.get(e.experimentId) ?? 0,
      };
    });

    return successResponse(items);
  } catch (error) {
    console.error("GET /api/experiments error:", error);
    return errorResponse("Не вдалося отримати експерименти");
  }
}
