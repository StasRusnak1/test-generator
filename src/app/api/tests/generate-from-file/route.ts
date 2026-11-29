import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { generateTestWithCapture } from "@/lib/ai/generation-pipeline";
import {
  extensionFromFilename,
  extractTextFromUploadedFile,
  getExtractorInfo,
} from "@/lib/documents/extract-text-from-file";
import {
  DOCUMENT_TEXT_MAX_CHARS,
  prepareDocumentTextForAi,
} from "@/lib/documents/prepare-document-text-for-ai";
import { saveGenerationRun } from "@/lib/generation-runs/record-generation-run";
import { generateTestRequestSchema } from "@/lib/validations/ai-generate";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { ZodError } from "zod";

const MAX_FILE_BYTES = 12 * 1024 * 1024;

export async function POST(request: Request) {
  // Збережений запуск невдалої генерації — щоб UI міг показати його статус і аналіз
  let failedRun: { generationRunId: string; outcome: string } | undefined;

  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const formData = await request.formData();
    const fileEntry = formData.get("file");

    if (!(fileEntry instanceof File)) {
      return errorResponse("Файл не передано", 400);
    }

    if (fileEntry.size <= 0) {
      return errorResponse("Порожній файл", 400);
    }

    if (fileEntry.size > MAX_FILE_BYTES) {
      return errorResponse("Файл завеликий (максимум 12 МБ)", 400);
    }

    const topic = String(formData.get("topic") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const difficulty = String(formData.get("difficulty") ?? "").trim();
    const questionCountRaw = formData.get("questionCount");
    const questionTypesRaw = formData.get("questionTypes");

    let questionTypes: unknown;
    try {
      questionTypes =
        typeof questionTypesRaw === "string"
          ? JSON.parse(questionTypesRaw)
          : questionTypesRaw;
    } catch {
      return errorResponse("Невірний формат типів питань", 400);
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const extracted = await extractTextFromUploadedFile(buffer, fileEntry.name);
    const { text: documentText, wasTruncated } =
      prepareDocumentTextForAi(extracted);

    if (wasTruncated) {
      return errorResponse(
        `Документ занадто великий: після очищення текст перевищує ${DOCUMENT_TEXT_MAX_CHARS.toLocaleString("uk-UA")} символів, тому його не можна обробити повністю. Скороти вміст або розділи матеріал на кілька файлів.`,
        413,
      );
    }

    if (documentText.length < 50) {
      return errorResponse(
        "У файлі замало тексту для генерації. Перевір формат або вміст документа.",
        400,
      );
    }

    const params = generateTestRequestSchema.parse({
      topic,
      description,
      difficulty,
      questionCount:
        typeof questionCountRaw === "string"
          ? Number(questionCountRaw)
          : Number(questionCountRaw),
      questionTypes,
      documentText,
    });

    const extension = extensionFromFilename(fileEntry.name);
    const { outcome, record } = await generateTestWithCapture(params, {
      filename: fileEntry.name,
      extension,
      ...(extension ? { extractor: getExtractorInfo(extension) } : {}),
    });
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
    console.error("POST /api/tests/generate-from-file error:", error);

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
