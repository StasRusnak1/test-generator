import mammothPackage from "mammoth/package.json";
import pdfParsePackage from "pdf-parse/package.json";

export type SupportedExt = "pdf" | "docx" | "txt";

/** Ідентифікатор і версія екстрактора тексту — для відтворюваності GenerationRun */
export function getExtractorInfo(ext: SupportedExt): {
  id: string;
  version: string;
} {
  if (ext === "pdf") {
    return { id: "pdf-parse", version: pdfParsePackage.version };
  }
  if (ext === "docx") {
    return { id: "mammoth", version: mammothPackage.version };
  }
  return { id: "utf8", version: "1" };
}

export function extensionFromFilename(filename: string): SupportedExt | null {
  const n = filename.trim().toLowerCase();
  if (n.endsWith(".pdf")) {
    return "pdf";
  }
  if (n.endsWith(".docx")) {
    return "docx";
  }
  if (n.endsWith(".txt")) {
    return "txt";
  }
  return null;
}

export async function extractTextFromUploadedFile(
  buffer: Buffer,
  filename: string,
): Promise<string> {
  const ext = extensionFromFilename(filename);
  if (!ext) {
    throw new Error("Підтримуються лише файли .pdf, .docx та .txt");
  }

  if (ext === "txt") {
    return buffer.toString("utf8");
  }

  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    return result.value ?? "";
  }

  const mod = await import("pdf-parse");
  const pdfParse = (
    mod as unknown as {
      default?: (data: Buffer) => Promise<{ text?: string }>;
    }
  ).default;

  if (typeof pdfParse !== "function") {
    throw new Error("Модуль pdf-parse недоступний");
  }

  const res = await pdfParse(buffer);
  return String(res.text ?? "");
}
