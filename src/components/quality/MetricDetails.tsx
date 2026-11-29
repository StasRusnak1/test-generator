import type { DiversityDetails, FormatDetails, MetricResult, RelevanceDetails } from "@/lib/quality/types";
import {
  FORMAT_CHECK_TEXT,
  FORMAT_NOTE_TEXT,
  formatScore,
  rawQuestionText,
  reasonText,
} from "./quality-labels";

/** Рамка розгорнутого опису метрики */
export function DetailSection({
  title,
  subtitle,
  children,
  defaultOpen = false,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen} className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p> : null}
        </div>
        <span className="text-sm text-slate-600 transition group-open:rotate-180">▾</span>
      </summary>
      <div className="border-t border-slate-100 px-6 py-5">{children}</div>
    </details>
  );
}

export function UnavailableNote({ metric }: { metric: MetricResult }) {
  return (
    <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
      {metric.status === "error" ? "Помилка обчислення. " : ""}
      {reasonText(metric.reason)}
    </p>
  );
}

const questionLabel = (index: number) => `Питання ${index + 1}`;

export function FormatChecksDetails({ metric }: { metric: MetricResult<FormatDetails> }) {
  const details = metric.details;
  if (!details) {
    return <UnavailableNote metric={metric} />;
  }
  const applicable = details.checks.filter((c) => c.applicable);
  const failed = applicable.filter((c) => c.passed === false);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-6">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Пройдено перевірок</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {details.passed} <span className="text-base font-medium text-slate-600">/ {details.applicable}</span>
          </p>
        </div>
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Не пройдено</p>
          <p className={`mt-1 text-2xl font-bold ${failed.length ? "text-rose-700" : "text-emerald-700"}`}>
            {failed.length}
          </p>
        </div>
      </div>

      {details.failedGeneration ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Модель не повернула придатного JSON-об&apos;єкта: S_format = 0, решта перевірок не оцінюється.
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-[13px] font-semibold uppercase tracking-wide text-slate-700">
              <th className="py-2 pr-3 font-semibold">ID</th>
              <th className="py-2 pr-3 font-semibold">Перевірка</th>
              <th className="py-2 pr-3 font-semibold">Результат</th>
            </tr>
          </thead>
          <tbody>
            {details.checks.map((check) => (
              <tr key={check.id} className="border-b border-slate-100 last:border-0">
                <td className="py-2 pr-3 font-mono text-[13px] text-slate-600">{check.id}</td>
                <td className="py-2 pr-3 text-slate-800">
                  {FORMAT_CHECK_TEXT[check.id] ?? check.name}
                  {check.failingItems?.length ? (
                    <span className="block text-[13px] text-rose-700">
                      Порушено в: {check.failingItems.map((i) => i + 1).join(", ")}
                    </span>
                  ) : null}
                </td>
                <td className="py-2 pr-3">
                  {!check.applicable || check.passed === null ? (
                    <span className="text-[13px] font-medium text-slate-600">
                      N/A · не застосовна{check.note ? ` (${FORMAT_NOTE_TEXT[check.note] ?? check.note})` : ""}
                    </span>
                  ) : check.passed ? (
                    <span className="font-semibold text-emerald-700">✓ так</span>
                  ) : (
                    <span className="font-semibold text-rose-700">✗ ні</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RelevanceDetailsView({
  metric,
  rawQuestions,
  excerptText,
}: {
  metric: MetricResult<RelevanceDetails>;
  rawQuestions: unknown[];
  excerptText: string | null;
}) {
  const details = metric.details;
  if (metric.status !== "ok" || !details) {
    return <UnavailableNote metric={metric} />;
  }
  const chunkByIndex = new Map(details.chunks.map((c) => [c.index, c]));

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Джерело поділено на {details.chunks.length} фрагментів; для кожного питання показано найподібніший.
        {details.zeroVectorQuestions.length
          ? ` Питань без жодного спільного терміну з джерелом: ${details.zeroVectorQuestions.length}.`
          : ""}
      </p>
      <ul className="space-y-3">
        {details.perQuestion.map((q) => {
          const chunk = q.bestChunkIndex !== null ? chunkByIndex.get(q.bestChunkIndex) : undefined;
          return (
            <li key={q.questionIndex} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-slate-600">{questionLabel(q.questionIndex)}</p>
                  <p className="mt-1 text-sm text-slate-900">{rawQuestionText(rawQuestions[q.questionIndex])}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg font-bold text-slate-900">{formatScore(q.similarity01)}</p>
                  <p className="text-[13px] text-slate-600">
                    {q.bestChunkIndex !== null ? `фрагмент №${q.bestChunkIndex + 1}` : "немає збігу"}
                  </p>
                </div>
              </div>
              {chunk && excerptText ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-[13px] font-medium text-slate-600 hover:text-slate-900">
                    Показати фрагмент джерела
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-[13px] leading-relaxed text-slate-700">
                    {excerptText.slice(chunk.start, chunk.end)}
                  </p>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function DiversityDetailsView({
  metric,
  rawQuestions,
}: {
  metric: MetricResult<DiversityDetails>;
  rawQuestions: unknown[];
}) {
  const details = metric.details;
  if (metric.status !== "ok" || !details) {
    return <UnavailableNote metric={metric} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-6">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">S_diversity</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatScore(metric.value)}</p>
        </div>
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Середня попарна подібність</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatScore(details.meanSimilarity01)}</p>
        </div>
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Пар порівняно</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{details.pairCount}</p>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold text-slate-800">Найподібніші пари питань</p>
        <ul className="space-y-3">
          {details.topPairs.map((pair) => (
            <li key={`${pair.i}-${pair.j}`} className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-[13px] font-semibold text-slate-600">
                  {questionLabel(pair.i)} ↔ {questionLabel(pair.j)}
                </p>
                <p className="text-sm font-bold text-slate-900">подібність {formatScore(pair.similarity01)}</p>
              </div>
              <p className="text-sm text-slate-800">{rawQuestionText(rawQuestions[pair.i])}</p>
              <p className="mt-1 text-sm text-slate-800">{rawQuestionText(rawQuestions[pair.j])}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
