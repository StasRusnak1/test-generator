/** Українські підписи та пояснення для UI аналізу якості (docs/quality-analysis.md). */
import type { FormatCheckId, MetricId, MetricStatus } from "@/lib/quality/types";
import type { AnalysisBackendId, GenerationOutcome } from "@/types/quality";

export const METRIC_META: Record<MetricId, { symbol: string; label: string; hint: string }> = {
  format: {
    symbol: "S_format",
    label: "Формат",
    hint: "Частка формальних перевірок структури відповіді моделі, що пройшли.",
  },
  relevance: {
    symbol: "S_relevance",
    label: "Релевантність",
    hint: "Середня максимальна подібність питань до фрагментів навчального матеріалу.",
  },
  diversity: {
    symbol: "S_diversity",
    label: "Різноманітність",
    hint: "1 − середня попарна подібність питань тесту.",
  },
  distractors: {
    symbol: "S_distractors",
    label: "Дистрактори",
    hint: "Якість неправильних варіантів: правдоподібність, некоректність, відмінність, мова.",
  },
};

export const METRIC_ORDER: MetricId[] = ["format", "relevance", "diversity", "distractors"];

export type DisplayStatus = "ok" | "na" | "error";

export function displayStatus(status: MetricStatus | "not_applicable" | undefined): DisplayStatus {
  if (status === "ok") {
    return "ok";
  }
  return status === "error" ? "error" : "na";
}

export const STATUS_META: Record<DisplayStatus, { label: string; icon: string; badge: string }> = {
  ok: { label: "OK", icon: "✓", badge: "bg-emerald-50 text-emerald-800 ring-emerald-300" },
  na: { label: "N/A", icon: "", badge: "bg-slate-100 text-slate-700 ring-slate-300" },
  error: { label: "Помилка", icon: "✗", badge: "bg-rose-50 text-rose-800 ring-rose-300" },
};

export function formatScore(value: number | null | undefined, digits = 3): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return value.toLocaleString("uk-UA", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

const REASON_TEXT: Record<string, string> = {
  generation_failed: "Модель не повернула придатного JSON-об'єкта, тому метрика не обчислюється.",
  no_source_excerpt: "Тест згенеровано лише за темою, без документа — немає матеріалу для порівняння.",
  no_source_chunks: "Уривок джерела не дав жодного фрагмента для порівняння.",
  no_analyzable_questions: "У відповіді немає жодного питання з текстом, придатного для аналізу.",
  fewer_than_two_analyzable_questions: "Для попарного порівняння потрібно щонайменше два питання.",
  judge_invalid_output: "Відповідь моделі-судді для частини питань непридатна, тому значення не обчислено.",
  infrastructure_failed: "Генерація не відбулася через інфраструктурний збій.",
};

export function reasonText(reason: string | undefined): string {
  if (!reason) {
    return "Метрика недоступна для цієї генерації.";
  }
  return REASON_TEXT[reason] ?? `Метрика недоступна (${reason}).`;
}

export const QT_MISSING_TEXT =
  "Q(T) обчислюється лише тоді, коли всі чотири метрики мають статус OK (без перерозподілу ваг).";

export const FORMAT_CHECK_TEXT: Record<FormatCheckId, string> = {
  F01: "Відповідь моделі не порожня",
  F02: "Відповідь — чистий JSON без markdown-обгортки чи додаткового тексту",
  F03: "Поле title — непорожній рядок",
  F04: "Поле topic — непорожній рядок",
  F05: "Поле description — непорожній рядок",
  F06: "Складність збігається із запитаною",
  F07: "Поле questionCount дорівнює запитаній кількості",
  F08: "Поле questionTypes містить лише запитані типи",
  F09: "Поле questions є масивом",
  F10: "Кількість питань дорівнює запитаній",
  F11: "Кожне питання є об'єктом",
  F12: "Ідентифікатори питань непорожні й унікальні",
  F13: "Типи питань належать до запитаних",
  F14: "Кожне питання має непорожній текст",
  F15: "Кожне питання має непорожнє пояснення",
  F16: "Питання з вибором мають 3–5 варіантів",
  F17: "Варіанти відповіді непорожні й не повторюються",
  F18: "Одиночний вибір: рівно одна правильна відповідь серед варіантів",
  F19: "Множинний вибір: правильні відповіді коректні й серед варіантів",
  F20: "Правда/неправда: канонічні варіанти й відповідь",
  F21: "Коротка відповідь: без варіантів, одна непорожня відповідь",
  F22: "Тексти питань не повторюються",
};

export const FORMAT_NOTE_TEXT: Record<string, string> = {
  not_requested: "тип не запитувався",
  no_items_declare_type: "немає питань цього типу",
  not_evaluated_failed_generation: "не оцінюється для неуспішної генерації",
  questions_not_non_empty_array: "questions не є непорожнім масивом",
};

export const DISTRACTOR_SKIP_TEXT: Record<string, string> = {
  not_single_choice: "не є питанням з одиночним вибором",
  no_question_text: "немає тексту питання",
  invalid_correct_answer: "неможливо однозначно визначити правильну відповідь",
  fewer_than_two_distractors: "менше двох придатних дистракторів",
  no_source_chunks: "немає фрагментів джерела",
  no_best_source_chunk: "не знайдено релевантного фрагмента джерела",
};

export const OUTCOME_META: Record<GenerationOutcome, { label: string; icon: string; badge: string; description: string }> = {
  succeeded: {
    label: "Успішно",
    icon: "✓",
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-300",
    description: "Модель повернула відповідь, яку застосунок перетворив на чернетку тесту.",
  },
  normalization_failed: {
    label: "Помилка структури",
    icon: "!",
    badge: "bg-amber-50 text-amber-900 ring-amber-300",
    description:
      "Модель повернула JSON, але він не відповідає схемі тесту. Це помилка моделі (а не інфраструктури); відповідь оцінюється, а S_format показує порушення.",
  },
  generation_failed: {
    label: "Немає придатного JSON",
    icon: "✗",
    badge: "bg-rose-50 text-rose-800 ring-rose-300",
    description:
      "Модель не повернула придатного JSON-об'єкта. S_format = 0, інші метрики не обчислюються.",
  },
  infrastructure_failed: {
    label: "Інфраструктурний збій",
    icon: "⊘",
    badge: "bg-slate-100 text-slate-800 ring-slate-400",
    description:
      "Запит до моделі не виконано (мережа, тайм-аут, HTTP-помилка чи відсутній ключ). Такі запуски не аналізуються й не входять у статистику.",
  },
};

export const BACKEND_META: Record<AnalysisBackendId, { label: string; description: string }> = {
  "qwen3-embedding@1": {
    label: "Ембединги (qwen3-embedding@1)",
    description: "Контекстні векторні подання з моделі qwen3-embedding:0.6b.",
  },
  "tfidf@1": {
    label: "TF-IDF (tfidf@1)",
    description: "Простий лексичний базовий метод: збіг слів після вилучення стоп-слів.",
  },
};

const QUESTION_TYPE_TEXT: Record<string, string> = {
  single_choice: "одиночний вибір",
  multiple_choice: "множинний вибір",
  true_false: "правда / неправда",
  short_answer: "коротка відповідь",
};

export function questionTypesText(types: string[]): string {
  return types.map((t) => QUESTION_TYPE_TEXT[t] ?? t).join(", ");
}

const PROVIDER_TEXT: Record<string, string> = {
  ollama: "Ollama, локально",
  openai: "OpenAI",
};

export function providerText(provider: string): string {
  return PROVIDER_TEXT[provider] ?? provider;
}

export const BACKEND_SCALE_NOTE =
  "Шкали S_relevance і S_diversity для TF-IDF та ембедингів різні: абсолютні значення двох методів не можна порівнювати напряму, лише ранжування.";

export function formatDateTime(dateString: string) {
  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}

/** Безпечне читання полів сирого (ненормалізованого) питання */
export function rawQuestionText(item: unknown): string {
  const text = (item as { text?: unknown } | null)?.text;
  return typeof text === "string" && text.trim() ? text.trim() : "(без тексту)";
}

export function rawQuestionOptions(item: unknown): string[] {
  const options = (item as { options?: unknown } | null)?.options;
  return Array.isArray(options) ? options.map((o) => (typeof o === "string" ? o : JSON.stringify(o))) : [];
}
