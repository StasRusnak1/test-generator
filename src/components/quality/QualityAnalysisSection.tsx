"use client";

import Link from "next/link";
import { useGenerationRunAnalysis } from "@/hooks/useGenerationRunAnalysis";
import { QualityAnalysisPanel } from "./QualityAnalysisPanel";

type QualityAnalysisSectionProps = {
  runId: string;
  /** Одразу виконати відсутні аналізи (після нової генерації) */
  autoAnalyze?: boolean;
};

/** Розділ «Аналіз якості» для тесту чи чернетки, згенерованих ШІ */
export function QualityAnalysisSection({ runId, autoAnalyze = false }: QualityAnalysisSectionProps) {
  const { run, isLoading, error, pending, analysisError, analyzeAll } = useGenerationRunAnalysis(runId, {
    autoAnalyze,
  });

  if (isLoading) {
    return <div className="h-48 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />;
  }

  if (error || !run) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Аналіз якості</h2>
        <p className="mt-2 text-sm text-slate-600">{error || "Дані генерації недоступні."}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <QualityAnalysisPanel run={run} pending={pending} analysisError={analysisError} onAnalyze={analyzeAll} />
      <div className="flex justify-end">
        <Link
          href={`/generations/${run._id}`}
          className="text-sm font-medium text-slate-600 transition hover:text-slate-900">
          Повні дані запуску генерації →
        </Link>
      </div>
    </div>
  );
}
