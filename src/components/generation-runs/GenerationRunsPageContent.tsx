"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MetricStatusBadge, OutcomeBadge } from "@/components/quality/QualityBadges";
import { BACKEND_META, formatDateTime, formatScore, OUTCOME_META, providerText } from "@/components/quality/quality-labels";
import { getGenerationRuns } from "@/services/quality.service";
import {
  ANALYSIS_BACKEND_IDS,
  type AnalysisBackendId,
  type GenerationOutcome,
  type GenerationRunListItem,
} from "@/types/quality";

const ALL = "all";

const selectClass =
  "cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200";

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function GenerationRunsPageContent() {
  const [items, setItems] = useState<GenerationRunListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [model, setModel] = useState(ALL);
  const [outcome, setOutcome] = useState(ALL);
  const [origin, setOrigin] = useState(ALL);
  const [backend, setBackend] = useState<AnalysisBackendId>("qwen3-embedding@1");

  useEffect(() => {
    async function load() {
      try {
        setIsLoading(true);
        setError("");
        setItems(await getGenerationRuns());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Не вдалося завантажити запуски генерації");
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  const models = useMemo(() => [...new Set(items.map((i) => i.model).filter(Boolean))].sort(), [items]);

  const filtered = useMemo(
    () =>
      items.filter(
        (i) =>
          (model === ALL || i.model === model) &&
          (outcome === ALL || i.outcome === outcome) &&
          (origin === ALL || i.origin === origin),
      ),
    [items, model, outcome, origin],
  );

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-8 text-white shadow-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="mb-3 inline-flex rounded-full bg-white/10 px-3 py-1 text-[13px] font-medium tracking-wide text-indigo-100">
                Аналіз якості
              </p>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Генерації</h1>
              <p className="mt-3 text-sm leading-6 text-indigo-50 sm:text-base">
                Усі запуски генерації тестів — зокрема невдалі — з оцінкою якості сирої відповіді моделі.
              </p>
            </div>
            <Link
              href="/experiments"
              className="inline-flex cursor-pointer items-center justify-center rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100">
              Результати експериментів
            </Link>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
          <FilterSelect
            label="Модель"
            value={model}
            onChange={setModel}
            options={[{ value: ALL, label: "Усі моделі" }, ...models.map((m) => ({ value: m, label: m }))]}
          />
          <FilterSelect
            label="Результат генерації"
            value={outcome}
            onChange={setOutcome}
            options={[
              { value: ALL, label: "Усі" },
              ...(Object.keys(OUTCOME_META) as GenerationOutcome[]).map((o) => ({
                value: o,
                label: OUTCOME_META[o].label,
              })),
            ]}
          />
          <FilterSelect
            label="Походження"
            value={origin}
            onChange={setOrigin}
            options={[
              { value: ALL, label: "Усі" },
              { value: "app", label: "Застосунок" },
              { value: "experiment", label: "Експеримент" },
            ]}
          />
          <FilterSelect
            label="Метод аналізу (для Q(T))"
            value={backend}
            onChange={(v) => setBackend(v as AnalysisBackendId)}
            options={ANALYSIS_BACKEND_IDS.map((b) => ({ value: b, label: BACKEND_META[b].label }))}
          />
        </div>

        {error ? (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div>
        ) : null}

        {isLoading ? (
          <div className="h-96 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-lg font-semibold text-slate-900">
              {items.length === 0 ? "Поки немає жодної генерації" : "Нічого не знайдено"}
            </p>
            <p className="mt-2 text-sm text-slate-600">
              {items.length === 0
                ? "Згенеруй тест за допомогою ШІ — запуск і його аналіз з'являться тут."
                : "Спробуй змінити фільтри."}
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 text-sm text-slate-600">
              <span>
                Запусків: <span className="font-semibold text-slate-800">{filtered.length}</span>
                {filtered.length !== items.length ? <span className="text-slate-600"> з {items.length}</span> : null}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[56rem] text-left text-sm">
                <thead className="bg-slate-50 text-[13px] font-semibold uppercase tracking-wide text-slate-700">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Дата</th>
                    <th className="px-5 py-3 font-semibold">Модель</th>
                    <th className="px-5 py-3 font-semibold">Результат</th>
                    <th className="px-5 py-3 font-semibold">Промпт</th>
                    <th className="px-5 py-3 font-semibold">Джерело / тема</th>
                    <th className="px-5 py-3 text-right font-semibold">Q(T)</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((run) => {
                    const analysis = run.analyses.find((a) => a.backend === backend);
                    return (
                      <tr key={run._id} className="border-t border-slate-100 align-top transition hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-5 py-3 text-slate-800">{formatDateTime(run.createdAt)}</td>
                        <td className="whitespace-nowrap px-5 py-3">
                          <p className="font-medium text-slate-900">{run.model || "—"}</p>
                          <p className="text-[13px] text-slate-700">{providerText(run.provider)}</p>
                        </td>
                        <td className="px-5 py-3">
                          <OutcomeBadge outcome={run.outcome} />
                        </td>
                        <td className="px-5 py-3 font-mono text-[13px] font-medium text-slate-800">{run.promptVariant ?? "—"}</td>
                        <td className="max-w-xs px-5 py-3">
                          <p className="truncate text-slate-900" title={run.topic}>
                            {run.topic || "—"}
                          </p>
                          <p className="truncate text-[13px] text-slate-700">
                            {run.experiment
                              ? `${run.experiment.id} · повтор ${run.experiment.repeatIndex + 1}${run.experiment.attempt > 1 ? ` · спроба ${run.experiment.attempt}` : ""}`
                              : run.sourceLabel ?? (run.mode === "topic" ? "лише тема" : "")}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          {analysis ? (
                            analysis.aggregate.status === "ok" ? (
                              <span className="text-base font-bold text-slate-900">{formatScore(analysis.aggregate.value)}</span>
                            ) : (
                              <MetricStatusBadge status={analysis.aggregate.status} />
                            )
                          ) : (
                            <span className="text-[13px] text-slate-600">
                              {run.outcome === "infrastructure_failed" ? "не аналізується" : "немає аналізу"}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <Link
                            href={`/generations/${run._id}`}
                            className="inline-flex rounded-xl bg-slate-900 px-3 py-1.5 text-[13px] font-medium text-white transition hover:bg-slate-800">
                            Деталі
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
