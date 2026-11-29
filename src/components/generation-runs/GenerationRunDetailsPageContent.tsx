"use client";

import Link from "next/link";
import { QualityAnalysisPanel } from "@/components/quality/QualityAnalysisPanel";
import { OutcomeBadge } from "@/components/quality/QualityBadges";
import { formatDateTime, OUTCOME_META, providerText, questionTypesText } from "@/components/quality/quality-labels";
import { useGenerationRunAnalysis } from "@/hooks/useGenerationRunAnalysis";
import type { GenerationRunDetail } from "@/types/quality";

function InfoCard({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">{label}</p>
      <div className="mt-2 break-words text-base font-semibold text-slate-900">{value}</div>
      {hint ? <div className="mt-1 break-words text-sm text-slate-700">{hint}</div> : null}
    </div>
  );
}

function OutcomeNotice({ run }: { run: GenerationRunDetail }) {
  if (run.outcome === "succeeded") {
    return null;
  }
  const tone =
    run.outcome === "infrastructure_failed"
      ? "border-slate-300 bg-slate-50 text-slate-700"
      : run.outcome === "normalization_failed"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-rose-200 bg-rose-50 text-rose-800";
  const message = run.response.errorMessage ?? run.parse.errorMessage ?? run.normalization.errorMessage;
  return (
    <div className={`mb-8 rounded-2xl border px-5 py-4 text-sm ${tone}`}>
      <p className="font-semibold">{OUTCOME_META[run.outcome].label}</p>
      <p className="mt-1">{OUTCOME_META[run.outcome].description}</p>
      {message ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-[13px] font-medium">Повідомлення про помилку</summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white/70 p-3 text-[13px]">
            {message}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export function GenerationRunDetailsPageContent({ runId }: { runId: string }) {
  const { run, isLoading, error, pending, analysisError, analyzeAll } = useGenerationRunAnalysis(runId);

  if (isLoading) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-8 h-44 animate-pulse rounded-3xl bg-slate-200" />
          <div className="h-96 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />
        </div>
      </section>
    );
  }

  if (error || !run) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-rose-200 bg-white p-10 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-slate-900">Не вдалося відкрити запуск генерації</h1>
            <p className="mt-3 text-sm text-slate-600">{error || "Запуск не знайдено."}</p>
            <Link
              href="/generations"
              className="mt-6 inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800">
              До списку генерацій
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const seed = run.llm.params.seed;
  const temperature = run.llm.params.temperature;

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-8 text-white shadow-xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <Link href="/generations" className="inline-flex cursor-pointer text-sm font-medium text-slate-200 transition hover:text-white">
                ← Усі генерації
              </Link>
              <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{run.topic || "Генерація без теми"}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-200">
                <OutcomeBadge outcome={run.outcome} />
                <span>{formatDateTime(run.createdAt)}</span>
                <span>· {run.origin === "experiment" ? "експеримент" : "застосунок"}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {run.savedTestId ? (
                <Link
                  href={`/tests/${run.savedTestId}`}
                  className="inline-flex cursor-pointer items-center justify-center rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100">
                  Збережений тест
                </Link>
              ) : null}
              {run.experiment ? (
                <Link
                  href={`/experiments/${encodeURIComponent(run.experiment.id)}`}
                  className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10">
                  Експеримент {run.experiment.id}
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        <OutcomeNotice run={run} />

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <InfoCard
            label="Модель"
            value={run.model || "—"}
            hint={`${providerText(run.llm.provider)}${run.llm.pinned ? " · версію зафіксовано" : ""}`}
          />
          <InfoCard
            label="Варіант промпту"
            value={<span className="font-mono">{run.promptVariant ?? "—"}</span>}
            hint={`${run.request.questionCount} питань · ${questionTypesText(run.request.questionTypes)}`}
          />
          <InfoCard
            label="Джерело"
            value={run.source ? run.sourceLabel ?? "документ" : "лише тема"}
            hint={
              run.source
                ? `у промпті ${run.source.excerptChars.toLocaleString("uk-UA")} з ${run.source.totalChars.toLocaleString("uk-UA")} символів`
                : undefined
            }
          />
          <InfoCard
            label="Параметри"
            value={`Температура ${typeof temperature === "number" ? temperature.toLocaleString("uk-UA") : "—"}${typeof seed === "number" ? ` · зерно ${seed}` : ""}`}
            hint={[
              run.response.latencyMs !== null ? `${(run.response.latencyMs / 1000).toFixed(1)} с` : null,
              run.response.promptTokens !== null ? `${run.response.promptTokens} + ${run.response.completionTokens ?? 0} токенів` : null,
              run.experiment ? `повтор ${run.experiment.repeatIndex + 1}, спроба ${run.experiment.attempt}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </div>

        <div className="mb-8">
          <QualityAnalysisPanel run={run} pending={pending} analysisError={analysisError} onAnalyze={analyzeAll} />
        </div>

        <details className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <summary className="cursor-pointer px-6 py-4 text-base font-semibold text-slate-900">
            Технічні деталі генерації
          </summary>
          <div className="space-y-4 border-t border-slate-100 px-6 py-5 text-sm text-slate-700">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[13px] font-medium text-slate-700">Розбір JSON</dt>
                <dd>
                  {run.parse.status}
                  {run.parse.repairs.length ? ` (${run.parse.repairs.join(", ")})` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-slate-700">Нормалізація</dt>
                <dd>
                  {run.normalization.status} · перетворень: {run.normalization.transformationCount}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-slate-700">Завершення відповіді</dt>
                <dd>{run.response.finishReason ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-slate-700">Digest моделі</dt>
                <dd className="break-all font-mono text-[13px]">{run.llm.modelDigest ?? "—"}</dd>
              </div>
            </dl>
            <div>
              <p className="mb-2 text-[13px] text-slate-600">Сира відповідь моделі</p>
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-900 p-4 text-[13px] leading-relaxed text-slate-100">
                {run.response.rawText ?? "(немає відповіді)"}
              </pre>
            </div>
          </div>
        </details>
      </div>
    </section>
  );
}
