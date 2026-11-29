"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { AttemptsProgressChart } from "@/components/results/AttemptsProgressChart";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  buildAttemptSeriesForSection,
  sectionsWithAttempts,
} from "@/lib/results/attempts-chart-series";
import { testDisplayTopic } from "@/lib/tests/test-display-name";
import { deleteResult, getResults } from "@/services/results.service";
import type { ResultListItem } from "@/types/results";

function formatDate(dateString: string) {
  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}

function formatDuration(seconds: number) {
  if (seconds <= 0) {
    return "—";
  }
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) {
    return `${s} с`;
  }
  return `${m} хв ${s} с`;
}

export function ResultsListPageContent() {
  const [items, setItems] = useState<ResultListItem[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResultListItem | null>(null);

  useEffect(() => {
    async function load() {
      try {
        setIsLoading(true);
        setError("");
        const data = await getResults();
        setItems(data);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Не вдалося завантажити результати";
        setError(message);
      } finally {
        setIsLoading(false);
      }
    }

    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return items;
    }
    return items.filter((row) => {
      const title = row.test?.title?.toLowerCase() ?? "";
      const topic = row.test?.topic?.toLowerCase() ?? "";
      const section = row.test?.section?.toLowerCase() ?? "";
      return (
        title.includes(q) || topic.includes(q) || section.includes(q)
      );
    });
  }, [items, search]);

  const sectionOptions = useMemo(
    () => sectionsWithAttempts(items),
    [items],
  );

  const [selectedSectionKey, setSelectedSectionKey] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (sectionOptions.length === 0) {
      setSelectedSectionKey(null);
      return;
    }
    setSelectedSectionKey((prev) => {
      if (prev && sectionOptions.some((t) => t.key === prev)) {
        return prev;
      }
      return sectionOptions[0]!.key;
    });
  }, [sectionOptions]);

  const sectionSeries = useMemo(() => {
    if (!selectedSectionKey) {
      return [];
    }
    return buildAttemptSeriesForSection(selectedSectionKey, items);
  }, [selectedSectionKey, items]);

  const selectedSectionLabel =
    sectionOptions.find((t) => t.key === selectedSectionKey)?.label ?? "";

  const openDeleteDialog = (
    row: ResultListItem,
    e: MouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDeleteTarget(row);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }
    const id = deleteTarget._id;
    try {
      setDeletingId(id);
      setError("");
      await deleteResult(id);
      setItems((prev) => prev.filter((r) => r._id !== id));
      setDeleteTarget(null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося видалити запис";
      setError(message);
    } finally {
      setDeletingId(null);
    }
  };

  const deleteDialogMessage = deleteTarget
    ? (() => {
        const title =
          testDisplayTopic(deleteTarget.test) || "запис без назви тесту";
        return `Видалити результат «${title}» від ${formatDate(deleteTarget.createdAt)}? Відновити його буде неможливо.`;
      })()
    : "";

  return (
    <section className="min-h-screen bg-slate-50">
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Видалити результат?"
        message={deleteDialogMessage}
        confirmLabel="Видалити"
        cancelLabel="Скасувати"
        pendingLabel="Видалення…"
        danger
        isBusy={Boolean(deletingId)}
        onCancel={() => {
          if (deletingId === null) {
            setDeleteTarget(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 p-8 text-white shadow-xl">
          <div className="max-w-2xl">
            <p className="mb-3 inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-medium tracking-wide text-emerald-100">
              Історія проходжень
            </p>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Мої результати
            </h1>
            <p className="mt-3 text-sm leading-6 text-emerald-100/90 sm:text-base">
              Усі збережені спроби проходження тестів. Відкрий запис, щоб
              переглянути розбір відповідей.
            </p>
          </div>
        </div>

        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук за назвою або розділом..."
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 shadow-sm outline-none ring-slate-900 focus:ring-2 sm:w-auto sm:flex-1"
          />
          {!isLoading ? (
            <p className="text-sm text-slate-500">
              Записів:{" "}
              <span className="font-semibold text-slate-800">
                {filtered.length}
              </span>
              {search.trim() ? (
                <span className="text-slate-400"> з {items.length}</span>
              ) : null}
            </p>
          ) : null}
        </div>

        {error ? (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        {!isLoading && sectionOptions.length > 0 && selectedSectionKey ? (
          <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-xl">
                <h2 className="text-lg font-semibold text-slate-900">
                  Динаміка за розділом
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Усі спроби з тестів, які ти відніс до обраного розділу, у
                  хронологічному порядку (включно з різними тестами в одному
                  розділі).
                </p>
              </div>
              <label className="flex w-full flex-col gap-1.5 text-sm lg:w-72">
                <span className="font-medium text-slate-700">Обрати розділ</span>
                <select
                  value={selectedSectionKey}
                  onChange={(e) => setSelectedSectionKey(e.target.value)}
                  className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200">
                  {sectionOptions.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label} ({t.count} спроб)
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <AttemptsProgressChart
              title={
                selectedSectionLabel
                  ? `Розділ: ${selectedSectionLabel}`
                  : "Розділ"
              }
              description="Кожна точка — окрема збережена спроба; у підказці — назва тесту та дата."
              data={sectionSeries}
              bare
            />
          </div>
        ) : null}

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="flex animate-pulse flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-stretch sm:gap-0 sm:p-0">
                <div className="min-h-[5.5rem] flex-1 space-y-3 sm:p-5">
                  <div className="h-5 w-2/3 max-w-md rounded bg-slate-200" />
                  <div className="h-4 w-1/2 max-w-xs rounded bg-slate-200" />
                  <div className="hidden h-10 max-w-sm rounded-xl bg-slate-100 sm:block" />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 sm:w-52 sm:flex-col sm:justify-center sm:border-l sm:border-t-0 sm:px-5 sm:py-5 sm:pt-5">
                  <div className="h-10 flex-1 rounded-xl bg-slate-100 sm:hidden" />
                  <div className="h-10 w-full rounded-2xl bg-slate-200 sm:w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <p className="text-lg font-semibold text-slate-900">
              {items.length === 0
                ? "Поки немає жодного результату"
                : "Нічого не знайдено"}
            </p>
            <p className="mt-2 text-sm text-slate-500">
              {items.length === 0
                ? "Пройди тест через «Мої тести» — після завершення результат з’явиться тут."
                : "Спробуй змінити запит пошуку."}
            </p>
            {items.length === 0 ? (
              <Link
                href="/tests"
                className="mt-6 inline-flex cursor-pointer rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white hover:bg-slate-800">
                Перейти до тестів
              </Link>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-3">
            {filtered.map((row) => (
              <li
                key={row._id}
                className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-200 hover:shadow-md sm:flex-row sm:items-stretch sm:gap-0 sm:p-0">
                <Link
                  href={`/results/${row._id}`}
                  className="flex min-w-0 flex-1 cursor-pointer flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-slate-900">
                      {row.test
                        ? testDisplayTopic(row.test) ||
                          "Тест недоступний (можливо видалено)"
                        : "Тест недоступний (можливо видалено)"}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {row.test?.section?.trim() ? (
                        <span>Розділ: {row.test.section.trim()} · </span>
                      ) : null}
                      {formatDate(row.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 sm:justify-end">
                    <div className="text-right">
                      <p className="text-xs uppercase tracking-wide text-slate-400">
                        Бал
                      </p>
                      <p className="text-lg font-bold text-slate-900">
                        {row.score}{" "}
                        <span className="text-sm font-medium text-slate-500">
                          / {row.totalQuestions}
                        </span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs uppercase tracking-wide text-slate-400">
                        Відсоток
                      </p>
                      <p className="text-lg font-bold text-emerald-700">
                        {row.percentage}%
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs uppercase tracking-wide text-slate-400">
                        Час
                      </p>
                      <p className="text-sm font-medium text-slate-700">
                        {formatDuration(row.timeSpent)}
                      </p>
                    </div>
                    <span className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white">
                      Відкрити
                    </span>
                  </div>
                </Link>
                <div className="flex items-center justify-end border-t border-slate-100 pt-4 sm:border-l sm:border-t-0 sm:px-5 sm:py-5 sm:pt-5">
                  <button
                    type="button"
                    onClick={(e) => openDeleteDialog(row, e)}
                    disabled={deletingId === row._id}
                    className="inline-flex items-center justify-center rounded-2xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60">
                    {deletingId === row._id ? "Видалення..." : "Видалити"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
