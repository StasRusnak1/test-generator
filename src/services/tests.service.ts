import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import type { RegenerateQuestionsRequest } from "@/lib/validations/ai-regenerate-questions";
import {
  ApiErrorResponse,
  ApiSuccessResponse,
  AiGeneratedTestBundle,
  CreateTestPayload,
  Question,
  Test,
} from "@/types/test";

export async function getTests(): Promise<Test[]> {
  const response = await fetch("/api/tests", {
    method: "GET",
    cache: "no-store",
  });

  const data: ApiSuccessResponse<Test[]> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося отримати список тестів",
    );
  }

  return data.data;
}

export async function getTestById(id: string): Promise<Test> {
  const response = await fetch(`/api/tests/${id}`, {
    method: "GET",
    cache: "no-store",
  });

  const data: ApiSuccessResponse<Test> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося отримати тест",
    );
  }

  return data.data;
}

export async function createTest(payload: CreateTestPayload): Promise<Test> {
  const response = await fetch("/api/tests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data: ApiSuccessResponse<Test> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося створити тест",
    );
  }

  return data.data;
}

export async function updateTest(
  id: string,
  payload: CreateTestPayload,
): Promise<Test> {
  const response = await fetch(`/api/tests/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data: ApiSuccessResponse<Test> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося оновити тест",
    );
  }

  return data.data;
}

/** Помилка генерації; generationRunId — збережений запуск (напр. normalization_failed) */
export class GenerationRequestError extends Error {
  constructor(
    message: string,
    readonly generationRunId?: string,
    readonly outcome?: string,
  ) {
    super(message);
    this.name = "GenerationRequestError";
  }
}

function generationError(data: ApiErrorResponse, fallback: string) {
  const details = data.details as
    | { generationRunId?: string; outcome?: string }
    | undefined;
  return new GenerationRequestError(
    data.message || fallback,
    details?.generationRunId,
    details?.outcome,
  );
}

export async function generateTestWithAi(
  body: GenerateTestRequest,
): Promise<AiGeneratedTestBundle> {
  const response = await fetch("/api/tests/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data: ApiSuccessResponse<AiGeneratedTestBundle> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw "message" in data
      ? generationError(data, "Не вдалося згенерувати тест")
      : new Error("Не вдалося згенерувати тест");
  }

  return data.data;
}

export async function generateTestFromFile(
  formData: FormData,
): Promise<AiGeneratedTestBundle> {
  const response = await fetch("/api/tests/generate-from-file", {
    method: "POST",
    body: formData,
  });

  const data: ApiSuccessResponse<AiGeneratedTestBundle> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw "message" in data
      ? generationError(data, "Не вдалося згенерувати тест з файлу")
      : new Error("Не вдалося згенерувати тест з файлу");
  }

  return data.data;
}

export type DocumentPreviewResponse = {
  excerpt: string;
  excerptShownChars: number;
  totalChars: number;
  normalizedTextForRegenerate?: string;
};

export async function previewDocumentText(
  formData: FormData,
): Promise<DocumentPreviewResponse> {
  const response = await fetch("/api/tests/preview-document", {
    method: "POST",
    body: formData,
  });

  const data: ApiSuccessResponse<DocumentPreviewResponse> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося отримати перегляд файлу",
    );
  }

  return data.data;
}

export async function regenerateSelectedQuestions(
  body: RegenerateQuestionsRequest,
): Promise<Question[]> {
  const response = await fetch("/api/tests/regenerate-questions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data: ApiSuccessResponse<{ questions: Question[] }> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data
        ? data.message
        : "Не вдалося перегенерувати обрані питання",
    );
  }

  return data.data.questions;
}

export async function deleteTest(id: string): Promise<void> {
  const response = await fetch(`/api/tests/${id}`, {
    method: "DELETE",
  });

  const data: ApiSuccessResponse<{ message: string }> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося видалити тест",
    );
  }
}
