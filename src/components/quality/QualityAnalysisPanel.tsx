"use client";

import { useState } from "react";
import { ANALYSIS_BACKEND_IDS, type AnalysisBackendId, type GenerationRunDetail } from "@/types/quality";
import { DistractorDetailsView } from "./DistractorDetails";
import { MetricScoreCard } from "./MetricScoreCard";
import { DetailSection, DiversityDetailsView, FormatChecksDetails, RelevanceDetailsView } from "./MetricDetails";
import { MetricStatusBadge } from "./QualityBadges";
import {
  BACKEND_META,
  BACKEND_SCALE_NOTE,
  formatDateTime,
  formatScore,
  METRIC_META,
  METRIC_ORDER,
  OUTCOME_META,
  QT_MISSING_TEXT,
  reasonText,
} from "./quality-labels";

type QualityAnalysisPanelProps = {
  run: GenerationRunDetail;
  /** Бекенди, аналіз яких зараз виконується */
  pending?: AnalysisBackendId[];
  analysisError?: string;
  onAnalyze?: () => void;
};

function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />;
}

export function QualityAnalysisPanel({ run, pending = [], analysisError, onAnalyze }: QualityAnalysisPanelProps) {
  const available = ANALYSIS_BACKEND_IDS.filter((b) => run.analyses.some((a) => a.backend === b));
  const [selected, setSelected] = useState<AnalysisBackendId | null>(null);
  // Типово — ембединги, якщо є обидва аналізи
  const backend = selected && available.includes(selected) ? selected : available[0] ?? null;
  const analysis = run.analyses.find((a) => a.backend === backend) ?? null;
  const missing = ANALYSIS_BACKEND_IDS.filter((b) => !available.includes(b));

  if (run.outcome === "infrastructure_failed") {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Аналіз якості</h2>
        <p className="mt-2 text-sm text-slate-600">{OUTCOME_META.infrastructure_failed.description}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">Аналіз якості</h2>
            <p className="mt-1 text-sm text-slate-600">
              Оцінюється сира відповідь моделі до будь-якого редагування. Усі значення — у межах [0, 1].
            </p>
          </div>
          {available.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Метод аналізу тексту</span>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                {available.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setSelected(b)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      b === backend ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                    }`}>
                    {BACKEND_META[b].label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {available.length === 2 ? (
          <p className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[13px] leading-5 text-sky-900">
            {BACKEND_SCALE_NOTE}
          </p>
        ) : null}

        {pending.length > 0 ? (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <Spinner />
            <span>
              Виконується аналіз якості ({pending.map((b) => BACKEND_META[b].label).join(", ")}). Це може тривати
              до кількох хвилин: суддя оцінює дистрактори кожного питання.
            </span>
          </div>
        ) : null}

        {analysisError ? (
          <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {analysisError}
          </p>
        ) : null}

        {pending.length === 0 && missing.length > 0 && onAnalyze ? (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              {available.length === 0 ? "Аналіз ще не виконувався." : "Ще не виконано:"}{" "}
              {missing.map((b) => BACKEND_META[b].label).join(", ")}. Потрібна локальна Ollama з моделями
              qwen3-embedding:0.6b та qwen3:4b-instruct.
            </p>
            <button
              type="button"
              onClick={onAnalyze}
              className="inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800">
              Виконати аналіз
            </button>
          </div>
        ) : null}

        {analysis ? (
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
            <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-900 bg-white p-6 text-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-base font-bold text-slate-900">Q(T)</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-800">Інтегральна якість тесту</p>
                </div>
                <MetricStatusBadge status={analysis.aggregate.status} />
              </div>
              <p className={`mt-6 text-5xl font-bold tracking-tight ${analysis.aggregate.status === "ok" ? "text-slate-900" : "text-slate-500"}`}>
                {analysis.aggregate.status === "ok" ? formatScore(analysis.aggregate.value) : "N/A"}
              </p>
              <div className="mt-6 space-y-1.5 border-t border-slate-300 pt-4 text-sm text-slate-800">
                {METRIC_ORDER.map((m) => (
                  <div key={m} className="flex items-center justify-between gap-3">
                    <span>
                      {analysis.aggregate.weights[m].toLocaleString("uk-UA")} × {METRIC_META[m].symbol}
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {analysis.metrics[m].status === "ok" ? formatScore(analysis.metrics[m].value) : "N/A"}
                    </span>
                  </div>
                ))}
                {analysis.aggregate.status !== "ok" ? <p className="pt-2 leading-5 text-slate-700">{QT_MISSING_TEXT}</p> : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {METRIC_ORDER.map((m) => (
                <MetricScoreCard
                  key={m}
                  symbol={METRIC_META[m].symbol}
                  label={METRIC_META[m].label}
                  hint={METRIC_META[m].hint}
                  status={analysis.metrics[m].status}
                  value={analysis.metrics[m].value}
                  unavailableText={reasonText(analysis.metrics[m].reason)}
                />
              ))}
            </div>
          </div>
        ) : null}

        {analysis ? (
          <p className="mt-4 text-sm text-slate-700">
            {BACKEND_META[backend!].description} Аналіз від {formatDateTime(analysis.createdAt)}.
          </p>
        ) : null}
      </div>

      {analysis ? (
        <div className="space-y-3">
          <DetailSection
            title="S_format — формальні перевірки"
            subtitle={
              analysis.metrics.format.details
                ? `Пройдено ${analysis.metrics.format.details.passed} з ${analysis.metrics.format.details.applicable} застосовних перевірок`
                : undefined
            }
            defaultOpen>
            <FormatChecksDetails metric={analysis.metrics.format} />
          </DetailSection>

          <DetailSection
            title="S_relevance — відповідність матеріалу"
            subtitle={`Метод: ${BACKEND_META[backend!].label}`}>
            <RelevanceDetailsView
              metric={analysis.metrics.relevance}
              rawQuestions={run.rawQuestions}
              excerptText={run.source?.excerptText ?? null}
            />
          </DetailSection>

          <DetailSection
            title="S_diversity — різноманітність питань"
            subtitle={`Метод: ${BACKEND_META[backend!].label}`}>
            <DiversityDetailsView metric={analysis.metrics.diversity} rawQuestions={run.rawQuestions} />
          </DetailSection>

          <DetailSection
            title="S_distractors — якість дистракторів"
            subtitle="Однаковий для обох методів: завжди ембединги qwen3-embedding@1 і суддя distractor-judge@1">
            <DistractorDetailsView metric={analysis.metrics.distractors} rawQuestions={run.rawQuestions} />
          </DetailSection>
        </div>
      ) : null}
    </div>
  );
}
