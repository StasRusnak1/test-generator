import type {
  ResultListItem,
  ResultWithTest,
  SubmitTestPayload,
  SubmitTestResponse,
} from "@/types/results";
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
} from "@/types/test";

export async function submitTest(
  testId: string,
  payload: SubmitTestPayload,
): Promise<SubmitTestResponse> {
  const response = await fetch(`/api/tests/${testId}/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      answers: payload.answers,
      timeSpent: payload.timeSpent ?? 0,
    }),
  });

  const data: ApiSuccessResponse<SubmitTestResponse> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося надіслати відповіді",
    );
  }

  return data.data;
}

export async function getResults(): Promise<ResultListItem[]> {
  const response = await fetch("/api/results", {
    method: "GET",
    cache: "no-store",
  });

  const data: ApiSuccessResponse<ResultListItem[]> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося отримати результати",
    );
  }

  return data.data;
}

export async function deleteResult(resultId: string): Promise<void> {
  const response = await fetch(`/api/results/${resultId}`, {
    method: "DELETE",
  });

  const data: ApiSuccessResponse<{ message: string }> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося видалити результат",
    );
  }
}

export async function getResultById(
  resultId: string,
): Promise<ResultWithTest> {
  const response = await fetch(`/api/results/${resultId}`, {
    method: "GET",
    cache: "no-store",
  });

  const data: ApiSuccessResponse<ResultWithTest> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося отримати результат",
    );
  }

  return data.data;
}
