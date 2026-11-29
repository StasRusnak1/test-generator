import type { GenerateTestRequest } from "@/lib/validations/ai-generate";

export const TEST_GENERATION_SYSTEM_PROMPT = `Ти генератор навчальних тестів. Відповідаєш виключно валідним JSON відповідно до інструкції користувача. Усі тексти для учнів (назва, опис, питання, варіанти, пояснення) — українською. Для типу true_false поле options завжди ["true","false"], correctAnswers — ["true"] або ["false"]. Не використовуй markdown.`;

export type BuildTestGenerationUserMessageOptions = {
  descriptionMaxChars?: number;
  documentExcerptMaxChars?: number;
};

export type AiDocumentPromptMeta = {
  documentTotalChars: number;
  documentPromptChars: number;
  descriptionPromptChars: number;
};

export function resolveAiProvider(): "openai" | "ollama" {
  return process.env.AI_PROVIDER?.trim().toLowerCase() === "ollama" ? "ollama" : "openai";
}

export type PromptLimits = {
  excerptMaxChars: number;
  descriptionMaxChars: number;
};

export function resolvePromptLimits(
  options?: BuildTestGenerationUserMessageOptions,
): PromptLimits {
  const opts = options ?? {};
  return {
    excerptMaxChars: opts.documentExcerptMaxChars ?? 45_000,
    descriptionMaxChars: opts.descriptionMaxChars ?? 6000,
  };
}

export type PromptExcerpt = {
  /** Рівно той текст документа, що потрапляє в промпт */
  text: string;
  end: number;
  truncated: boolean;
  /** documentText.trim() — джерело, з якого взято уривок (не зберігається повністю) */
  source: string;
};

/** Єдине місце вибору уривка документа для промпту (генерація та перегенерація). */
export function selectPromptExcerpt(
  documentText: string | undefined,
  maxChars: number,
): PromptExcerpt | null {
  const source = documentText?.trim();
  if (!source) {
    return null;
  }
  const text = source.slice(0, maxChars);
  return {
    text,
    end: text.length,
    truncated: source.length > maxChars,
    source,
  };
}

export function computeDocumentPromptMeta(
  params: Pick<GenerateTestRequest, "documentText" | "description">,
): AiDocumentPromptMeta | null {
  const doc = params.documentText?.trim();
  if (!doc) {
    return null;
  }
  const { excerptMaxChars: docMax, descriptionMaxChars: descMax } =
    resolvePromptLimits();
  const descRaw = (params.description ?? "").trim();
  return {
    documentTotalChars: doc.length,
    documentPromptChars: Math.min(doc.length, docMax),
    descriptionPromptChars: Math.min(descRaw.length, descMax),
  };
}

export function buildTestGenerationUserMessage(
  params: GenerateTestRequest,
  options?: BuildTestGenerationUserMessageOptions,
): string {
  const { excerptMaxChars: docMax, descriptionMaxChars: descCap } =
    resolvePromptLimits(options);
  const types = params.questionTypes.join(", ");
  const descRaw = params.description?.trim();
  let descForPrompt = descRaw ?? "";
  if (descForPrompt.length > descCap) {
    descForPrompt = `${descForPrompt.slice(0, descCap)}\n[…обрізано через ліміт промпту]`;
  }
  const descBlock = descForPrompt
    ? descForPrompt
    : "Додаткові вимоги не вказані — зроби збалансований тест за темою та складністю.";
  const excerpt = selectPromptExcerpt(params.documentText, docMax);
  const docSlice = excerpt?.text ?? "";
  const docTailNote = excerpt?.truncated
    ? `\n(У промпт потрапила лише початкова частина документа — ${docMax.toLocaleString("uk-UA")} символів з ${excerpt.source.length.toLocaleString("uk-UA")}.)`
    : "";
  const docBlock =
    docSlice.length > 0
      ? `

Джерело змісту (уривок з завантаженого документа). Питання мають перевіряти розуміння цього матеріалу; не вигадуй факти, яких немає в тексті. Не вставляй довгі цитати в формулювання питань — перефразуй стисло.${docTailNote}
---
${docSlice}
---
`
      : "";
  return `Згенеруй тест українською мовою з такими параметрами:
- Тема: ${params.topic}
- Складність: ${params.difficulty} (easy — базовий рівень, medium — середній, hard — глибоке розуміння)
- Кількість питань: рівно ${params.questionCount}
- Дозволені типи питань (використовуй ЛИШЕ ці значення в полі type): ${types}

Вимоги викладача / зміст тесту:
${descBlock}
${docBlock}
Поверни ОДИН JSON-об'єкт без Markdown і без пояснень поза JSON. Структура:
{
  "title": "коротка назва тесту",
  "topic": "тема (може збігатися з вхідною)",
  "description": "1–3 речини про що тест",
  "difficulty": "${params.difficulty}",
  "questionTypes": [перелік типів, які реально використані],
  "questionCount": ${params.questionCount},
  "questions": [ ... рівно ${params.questionCount} елементів ... ]
}

Для кожного елемента questions:
- "id": унікальний рядок, наприклад "q1", "q2"
- "type": один з: ${types}
- "text": формулювання питання українською
- "options": для short_answer завжди []. Для true_false ЗАВЖДИ рівно ["true","false"] (латиниця, нижній регістр). Для single_choice та multiple_choice — 3–5 змістовних варіантів, усі різні рядки
- "correctAnswers": для single_choice — масив з ОДНОГО рядка, який точно збігається з одним з options. Для multiple_choice — один або кілька рядків з options. Для true_false — ["true"] або ["false"]. Для short_answer — один рядок з канонічною правильною відповіддю
- "explanation": коротке пояснення українською, чому відповідь правильна

Важливо: questionCount у корені JSON і довжина масиву questions мають дорівнювати ${params.questionCount}. Не дублюй однакові варіанти в межах одного питання.`;
}
