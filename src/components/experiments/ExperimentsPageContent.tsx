"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatDateTime } from "@/components/quality/quality-labels";
import { getExperiments } from "@/services/quality.service";
import type { ExperimentListItem } from "@/types/quality";

export function ExperimentsPageContent() {
  const [items, setItems] = useState<ExperimentListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        setIsLoading(true);
        setError("");
        setItems(await getExperiments());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Не вдалося завантажити експерименти");
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-8 text-white shadow-xl">
          <Link href="/generations" className="inline-flex cursor-pointer text-sm font-medium text-slate-200 transition hover:text-white">
            ← Усі генерації
          </Link>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Експерименти</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-indigo-50 sm:text-base">
            Порівняння моделей, варіантів промпту та методів аналізу на тих самих джерелах. Тут — лише перегляд
            результатів.
          </p>
        </div>

        {error ? (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">{error}</div>
        ) : null}

        {isLoading ? (
          <div className="h-40 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />
        ) : items.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-lg font-semibold text-slate-900">Експериментів поки немає</p>
            <p className="mt-2 text-sm text-slate-600">
              Запусти експеримент командою <code className="font-mono">npm run experiment:run -- &lt;config.json&gt;</code>.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((e) => (
              <li key={e.experimentId}>
                <Link
                  href={`/experiments/${encodeURIComponent(e.experimentId)}`}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-200 hover:shadow-md sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-mono text-base font-semibold text-slate-900">{e.experimentId}</p>
                    <p className="mt-1 text-sm text-slate-600">{e.description || "Без опису"}</p>
                    <p className="mt-1 text-[13px] text-slate-600">Створено {formatDateTime(e.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">Генерацій</p>
                      <p className="text-lg font-bold text-slate-900">
                        {e.completed} <span className="text-sm font-medium text-slate-600">/ {e.planned}</span>
                      </p>
                    </div>
                    <span className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white">Відкрити</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
