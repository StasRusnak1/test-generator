export type ParseRecovery = "none" | "code_fence" | "brace_slice";

export type ParseRepair = {
  kind: "trimmed_whitespace" | "extracted_code_fence" | "sliced_braces";
  /** Діапазон символів у обрізаному тексті, з якого взято JSON */
  detail?: string;
};

export type ParseOutcome =
  | {
      ok: true;
      value: unknown;
      /** Увесь вивід (після trim) — валідний JSON-об'єкт без обгорток (перевірка F02) */
      strict: boolean;
      recovery: ParseRecovery;
      repairs: ParseRepair[];
    }
  | { ok: false; errorMessage: string; repairs: ParseRepair[] };

function isPlainObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Той самий алгоритм, що й parseJsonFromLlmOutput, але без кидання помилок:
 * повертає спосіб відновлення JSON і перелік виправлень сирого виводу моделі.
 */
export function parseJsonFromLlmOutputDetailed(text: string): ParseOutcome {
  const repairs: ParseRepair[] = [];
  const trimmed = text.trim();
  if (trimmed !== text) {
    repairs.push({ kind: "trimmed_whitespace" });
  }
  if (!trimmed) {
    return { ok: false, errorMessage: "Порожня відповідь моделі", repairs };
  }

  try {
    const value = JSON.parse(trimmed) as unknown;
    return {
      ok: true,
      value,
      strict: isPlainObject(value),
      recovery: "none",
      repairs,
    };
  } catch {}

  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]?.trim()) {
    try {
      const value = JSON.parse(fence[1].trim()) as unknown;
      const start = fence.index ?? 0;
      repairs.push({
        kind: "extracted_code_fence",
        detail: `${start}-${start + fence[0].length}`,
      });
      return { ok: true, value, strict: false, recovery: "code_fence", repairs };
    } catch {}
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const value = JSON.parse(trimmed.slice(start, end + 1)) as unknown;
      repairs.push({ kind: "sliced_braces", detail: `${start}-${end + 1}` });
      return { ok: true, value, strict: false, recovery: "brace_slice", repairs };
    } catch {}
  }

  return {
    ok: false,
    errorMessage: "Модель повернула некоректний JSON",
    repairs,
  };
}

export function parseJsonFromLlmOutput(text: string): unknown {
  const result = parseJsonFromLlmOutputDetailed(text);
  if (!result.ok) {
    throw new Error(result.errorMessage);
  }
  return result.value;
}
