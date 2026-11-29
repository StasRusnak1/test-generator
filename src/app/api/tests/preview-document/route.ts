import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { extractTextFromUploadedFile } from "@/lib/documents/extract-text-from-file";
import {
  DOCUMENT_TEXT_MAX_CHARS,
  prepareDocumentTextForAi,
} from "@/lib/documents/prepare-document-text-for-ai";
import { errorResponse, successResponse } from "@/lib/utils/api-response";

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const PREVIEW_EXCERPT_CHARS = 2_500;

export async function POST(request: Request) {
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

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const extracted = await extractTextFromUploadedFile(buffer, fileEntry.name);
    const { text, wasTruncated } = prepareDocumentTextForAi(extracted);

    if (wasTruncated) {
      return errorResponse(
        `Документ занадто великий: після очищення текст перевищує ${DOCUMENT_TEXT_MAX_CHARS.toLocaleString("uk-UA")} символів. Скороти вміст або розділи матеріал.`,
        413,
      );
    }

    if (text.length < 50) {
      return errorResponse(
        "У файлі замало тексту для перегляду. Перевір формат або вміст документа.",
        400,
      );
    }

    const MAX_REGEN_CACHE = 8_000;

    return successResponse({
      excerpt: text.slice(0, PREVIEW_EXCERPT_CHARS),
      excerptShownChars: Math.min(PREVIEW_EXCERPT_CHARS, text.length),
      totalChars: text.length,
      normalizedTextForRegenerate:
        text.length <= MAX_REGEN_CACHE ? text : undefined,
    });
  } catch (error: unknown) {
    console.error("POST /api/tests/preview-document error:", error);
    const message =
      error instanceof Error ? error.message : "Не вдалося обробити файл";
    return errorResponse(message, 422);
  }
}
