"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BACKEND_META,
  BACKEND_SCALE_NOTE,
  formatDateTime,
  formatScore,
  METRIC_META,
  METRIC_ORDER,
  OUTCOME_META,
  providerText,
  questionTypesText,
} from "@/components/quality/quality-labels";
import { getExperiment } from "@/services/quality.service";
import type {
  AnalysisBackendId,
  ExperimentGroupSummary,
  ExperimentSummary,
  MetricAverage,
} from "@/types/quality";

function StatCard({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">{label}</p>
      <p className="mt-2 text-[28px] font-bold leading-tight text-slate-900">{value}</p>
      {hint ? <p className="mt-1 text-[13px] text-slate-700">{hint}</p> : null}
    </div>
  );
}

function AverageCell({ average }: { average: MetricAverage }) {
  if (average.mean === null) {
    return <span className="font-medium text-slate-600">N/A</span>;
  }
  return (
    <span>
      <span className="font-bold text-slate-900">{formatScore(average.mean)}</span>
      <span className="ml-1.5 text-[13px] text-slate-700">n={average.n}</span>
    </span>
  );
}

const COLUMNS = [...METRIC_ORDER, "aggregate"] as const;

function GroupTable({ title, groups, labelOf }: { title: string; groups: ExperimentGroupSummary[]; labelOf?: (key: string) => string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <h3 className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="bg-slate-50 text-[13px] font-semibold uppercase tracking-wide text-slate-700">
            <tr>
              <th className="px-5 py-2.5 font-semibold">Група</th>
              <th className="px-5 py-2.5 font-semibold">Генерацій</th>
              {COLUMNS.map((c) => (
                <th key={c} className="px-5 py-2.5 font-mono font-semibold normal-case">
                  {c === "aggregate" ? "Q(T)" : METRIC_META[c].symbol}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key} className="border-t border-slate-100">
                <td className="px-5 py-2.5 font-medium text-slate-800">{labelOf ? labelOf(g.key) : g.key}</td>
                <td className="px-5 py-2.5 text-slate-800">{g.runs}</td>
                {COLUMNS.map((c) => (
                  <td key={c} className="whitespace-nowrap px-5 py-2.5">
                    <AverageCell average={g.averages[c]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ExperimentDetailsPageContent({ experimentId }: { experimentId: string }) {
  const [summary, setSummary] = useState<ExperimentSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [backend, setBackend] = useState<AnalysisBackendId | null>(null);

  useEffect(() => {
    async function load() {
      try {
        setIsLoading(true);
        setError("");
        setSummary(await getExperiment(experimentId));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Не вдалося завантажити експеримент");
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, [experimentId]);

  if (isLoading) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-8 h-44 animate-pulse rounded-3xl bg-slate-200" />
          <div className="h-96 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />
        </div>
      </section>
    );
  }

  if (error || !summary) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-rose-200 bg-white p-10 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-slate-900">Не вдалося відкрити експеримент</h1>
            <p className="mt-3 text-sm text-slate-600">{error || "Експеримент не знайдено."}</p>
            <Link href="/experiments" className="mt-6 inline-flex rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white hover:bg-slate-800">
              До списку експериментів
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const current = summary.backends.find((b) => b.backend === backend) ?? summary.backends[0] ?? null;
  const generatorLabel = (id: string) => summary.generators.find((g) => g.id === id)?.model ?? id;
  const sourceLabel = (id: string) => summary.sources.find((s) => s.id === id)?.topic ?? id;

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-8 text-white shadow-xl">
          <Link href="/experiments" className="inline-flex cursor-pointer text-sm font-medium text-slate-200 transition hover:text-white">
            ← Усі експерименти
          </Link>
          <h1 className="mt-4 font-mono text-3xl font-bold tracking-tight sm:text-4xl">{summary.experimentId}</h1>
          <p className="mt-3 max-w-3xl text-base leading-7 text-white">
            Моделей: {summary.generators.length} · варіантів промпту: {summary.promptVariants.length} · джерел:{" "}
            {summary.sources.length} · повторів: {summary.repeats} · усього генерацій: {summary.planned}, по{" "}
            {summary.questionCount} питань
          </p>
          <p className="mt-2 text-sm text-slate-200">Створено {formatDateTime(summary.createdAt)}</p>
        </div>

        <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatCard
            label="Генерацій"
            value={
              <>
                {summary.completed} <span className="text-lg font-semibold text-slate-700">/ {summary.planned}</span>
              </>
            }
            hint={summary.missingSlots ? `ще не виконано: ${summary.missingSlots}` : "усі заплановані виконано"}
          />
          <StatCard label={`${OUTCOME_META.succeeded.icon} ${OUTCOME_META.succeeded.label}`} value={summary.outcomes.succeeded} />
          <StatCard label={`${OUTCOME_META.normalization_failed.icon} ${OUTCOME_META.normalization_failed.label}`} value={summary.outcomes.normalization_failed} />
          <StatCard label={`${OUTCOME_META.generation_failed.icon} ${OUTCOME_META.generation_failed.label}`} value={summary.outcomes.generation_failed} />
          <StatCard
            label={`${OUTCOME_META.infrastructure_failed.icon} Інфраструктурні збої`}
            value={summary.infrastructureFailedAttempts}
            hint={`повторено слотів: ${summary.retriedSlots}; не входять у статистику`}
          />
        </div>

        <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Моделі-генератори</p>
            <ul className="mt-3 space-y-2 text-sm">
              {summary.generators.map((g) => (
                <li key={g.id}>
                  <p className="font-semibold text-slate-900">{g.model}</p>
                  <p className="text-[13px] text-slate-700">{providerText(g.provider)}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Варіанти промпту та повтори</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {summary.promptVariants.map((v) => (
                <span key={v} className="rounded-full bg-slate-100 px-3 py-1 font-mono text-[13px] font-medium text-slate-900 ring-1 ring-inset ring-slate-300">
                  {v}
                </span>
              ))}
            </div>
            <p className="mt-3 text-sm text-slate-800">
              Повторів: {summary.repeats}
              {summary.seeds.some((s) => s !== null) ? ` · зерна генерації: ${summary.seeds.join(", ")}` : ""}
            </p>
            <p className="mt-1 text-sm text-slate-800">
              {summary.questionCount} питань · {questionTypesText(summary.questionTypes)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Джерела</p>
            <ul className="mt-3 space-y-1.5 text-sm text-slate-800">
              {summary.sources.map((s) => (
                <li key={s.id}>{s.topic}</li>
              ))}
            </ul>
          </div>
        </div>

        {current ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <h2 className="text-lg font-semibold text-slate-900">Середні значення метрик</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Середнє лише за метриками зі статусом OK (n — кількість таких генерацій). {BACKEND_SCALE_NOTE}
                </p>
                {summary.selfEvaluationRuns ? (
                  <p className="mt-2 text-sm text-violet-700">
                    Самооцінювання: {summary.selfEvaluationRuns} генерацій створено моделлю, що збігається із суддею
                    S_distractors (qwen3:4b-instruct) — їх слід розглядати окремо.
                  </p>
                ) : null}
              </div>
              <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-1">
                {summary.backends.map((b) => (
                  <button
                    key={b.backend}
                    type="button"
                    onClick={() => setBackend(b.backend)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      b.backend === current.backend ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                    }`}>
                    {BACKEND_META[b.backend].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              {COLUMNS.map((c) => (
                <div
                  key={c}
                  className={`rounded-2xl bg-white p-5 shadow-sm ${c === "aggregate" ? "border-2 border-slate-900" : "border border-slate-300"}`}>
                  <p className="font-mono text-base font-bold text-slate-900">
                    {c === "aggregate" ? "Q(T)" : METRIC_META[c].symbol}
                  </p>
                  <p className="text-sm text-slate-700">
                    {c === "aggregate" ? "Інтегральна якість" : METRIC_META[c].label}
                  </p>
                  <p className="mt-3 text-[32px] font-bold leading-none tracking-tight text-slate-900">
                    {current.overall[c].mean === null ? "N/A" : formatScore(current.overall[c].mean)}
                  </p>
                  <p className="mt-3 text-sm font-medium text-slate-800">
                    n = {current.overall[c].n} з {current.analyzedRuns}
                  </p>
                </div>
              ))}
            </div>

            <GroupTable title="За моделлю-генератором" groups={current.byGenerator} labelOf={generatorLabel} />
            <GroupTable title="За варіантом промпту" groups={current.byPromptVariant} />
            <GroupTable title="За джерелом" groups={current.bySource} labelOf={sourceLabel} />

            <div className="flex justify-end">
              <Link href="/generations" className="text-sm font-medium text-slate-700 transition hover:text-slate-900">
                Окремі генерації експерименту →
              </Link>
            </div>
          </div>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700 shadow-sm">
            Для цього експерименту ще немає аналізів якості.
          </p>
        )}

        <details className="mt-8 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <summary className="cursor-pointer px-6 py-4 text-base font-semibold text-slate-900">
            Технічні деталі експерименту
          </summary>
          <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 px-6 py-5 text-sm text-slate-800 sm:grid-cols-2">
            <div>
              <dt className="text-[13px] font-medium text-slate-700">Опис у конфігурації</dt>
              <dd>{summary.description || "—"}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-medium text-slate-700">SHA-256 конфігурації</dt>
              <dd className="break-all font-mono text-[13px]">{summary.configSha256}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-medium text-slate-700">Коміт застосунку</dt>
              <dd className="break-all font-mono text-[13px]">{summary.appCommit ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[13px] font-medium text-slate-700">Ідентифікатори джерел</dt>
              <dd className="font-mono text-[13px]">{summary.sources.map((s) => s.id).join(", ")}</dd>
            </div>
            {summary.generators.map((g) => (
              <div key={g.id}>
                <dt className="text-[13px] font-medium text-slate-700">Digest моделі {g.model}</dt>
                <dd className="break-all font-mono text-[13px]">{g.modelDigest ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </section>
  );
}
