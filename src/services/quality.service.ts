import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/test";
import type {
  AnalysisBackendId,
  ExperimentListItem,
  ExperimentSummary,
  GenerationRunDetail,
  GenerationRunListItem,
  QualityAnalysisView,
} from "@/types/quality";

async function unwrap<T>(response: Response, fallback: string): Promise<T> {
  const data: ApiSuccessResponse<T> | ApiErrorResponse = await response.json();

  if (!response.ok || !data.success) {
    throw new Error("message" in data ? data.message : fallback);
  }

  return data.data;
}

export async function getGenerationRuns(): Promise<GenerationRunListItem[]> {
  const response = await fetch("/api/generation-runs", { method: "GET", cache: "no-store" });
  return unwrap(response, "Не вдалося отримати запуски генерації");
}

export async function getGenerationRun(id: string): Promise<GenerationRunDetail> {
  const response = await fetch(`/api/generation-runs/${id}`, { method: "GET", cache: "no-store" });
  return unwrap(response, "Не вдалося отримати запуск генерації");
}

export async function analyzeGenerationRun(
  id: string,
  backend: AnalysisBackendId,
): Promise<QualityAnalysisView> {
  const response = await fetch(`/api/generation-runs/${id}/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ backend }),
  });
  return unwrap(response, "Не вдалося виконати аналіз якості");
}

export async function getExperiments(): Promise<ExperimentListItem[]> {
  const response = await fetch("/api/experiments", { method: "GET", cache: "no-store" });
  return unwrap(response, "Не вдалося отримати експерименти");
}

export async function getExperiment(id: string): Promise<ExperimentSummary> {
  const response = await fetch(`/api/experiments/${encodeURIComponent(id)}`, {
    method: "GET",
    cache: "no-store",
  });
  return unwrap(response, "Не вдалося отримати результати експерименту");
}
