"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { testDisplayTopic } from "@/lib/tests/test-display-name";
import { deleteResult, getResultById } from "@/services/results.service";
import type { ResultWithTest } from "@/types/results";
import type { Question } from "@/types/test";

type ResultDetailsPageContentProps = {
  resultId: string;
};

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

function getQuestionTypeLabel(type: Question["type"]) {
  switch (type) {
    case "single_choice":
      return "Одиночний вибір";
    case "multiple_choice":
      return "Множинний вибір";
    case "true_false":
      return "Правда / Неправда";
    case "short_answer":
      return "Коротка відповідь";
    default:
      return type;
  }
}

export function ResultDetailsPageContent({
  resultId,
}: ResultDetailsPageContentProps) {
  const router = useRouter();
  const [result, setResult] = useState<ResultWithTest | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        setIsLoading(true);
        setError("");
        const data = await getResultById(resultId);
        setResult(data);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Не вдалося завантажити результат";
        setError(message);
      } finally {
        setIsLoading(false);
      }
    }

    load();
  }, [resultId]);

  const handleConfirmDeleteFromHistory = async () => {
    try {
      setIsDeleting(true);
      setError("");
      await deleteResult(resultId);
      setDeleteDialogOpen(false);
      router.push("/results");
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося видалити запис";
      setError(message);
      setDeleteDialogOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const answerByQuestionId = useMemo(() => {
    if (!result) {
      return new Map<string, ResultWithTest["answers"][number]>();
    }
    return new Map(result.answers.map((a) => [a.questionId, a]));
  }, [result]);

  if (isLoading) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-8 min-h-[17rem] animate-pulse rounded-3xl bg-slate-200" />
          <div className="mb-4 h-7 w-56 animate-pulse rounded bg-slate-200" />
          <div className="space-y-6">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="mt-3 h-6 max-w-lg rounded bg-slate-200" />
                <div className="mt-4 h-14 rounded-xl bg-slate-100" />
                <div className="mt-3 h-12 rounded-xl bg-slate-100" />
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error && !result) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-rose-200 bg-white p-10 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-slate-900">
              Результат недоступний
            </h1>
            <p className="mt-3 text-sm text-slate-500">{error}</p>
            <Link
              href="/tests"
              className="mt-6 inline-flex cursor-pointer rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white hover:bg-slate-800">
              До списку тестів
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return null;
  }

  const { test } = result;

  return (
    <section className="min-h-screen bg-slate-50">
      <ConfirmDialog
        open={deleteDialogOpen}
        title="Видалити результат?"
        message="Цей запис буде видалено з історії без можливості відновлення."
        confirmLabel="Видалити"
        cancelLabel="Скасувати"
        pendingLabel="Видалення…"
        danger
        isBusy={isDeleting}
        onCancel={() => {
          if (!isDeleting) {
            setDeleteDialogOpen(false);
          }
        }}
        onConfirm={handleConfirmDeleteFromHistory}
      />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 p-8 text-white shadow-xl">
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link
              href="/results"
              className="cursor-pointer text-emerald-200 transition hover:text-white">
              ← Всі результати
            </Link>
            <Link
              href="/tests"
              className="cursor-pointer text-emerald-200 transition hover:text-white">
              Мої тести
            </Link>
          </div>
          <h1 className="mt-4 text-2xl font-bold sm:text-3xl">
            {testDisplayTopic(test)}
          </h1>
          <p className="mt-2 text-sm text-emerald-100">
            Завершено: {formatDate(result.createdAt)}
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-white/10 px-5 py-4 backdrop-blur">
              <p className="text-xs uppercase tracking-wide text-emerald-200">
                Результат
              </p>
              <p className="mt-2 text-3xl font-bold">
                {result.score}{" "}
                <span className="text-lg font-medium text-emerald-200">
                  / {result.totalQuestions}
                </span>
              </p>
              <p className="mt-1 text-sm text-emerald-100">
                {result.percentage}% правильних
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 px-5 py-4 backdrop-blur">
              <p className="text-xs uppercase tracking-wide text-emerald-200">
                Час
              </p>
              <p className="mt-2 text-2xl font-bold">
                {formatDuration(result.timeSpent)}
              </p>
              <Link
                href={`/tests/${test._id}`}
                className="mt-3 inline-block cursor-pointer text-sm font-medium text-white underline decoration-emerald-300 underline-offset-4 hover:text-emerald-100">
                Переглянути тест
              </Link>
            </div>
          </div>

          <div className="mt-6 border-t border-white/15 pt-6">
            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              disabled={isDeleting}
              className="inline-flex items-center justify-center rounded-2xl border border-rose-300/80 bg-rose-500/20 px-5 py-3 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/30 disabled:opacity-60">
              Видалити з історії
            </button>
          </div>
        </div>

        {error && result ? (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <h2 className="mb-4 text-xl font-bold text-slate-900">
          Розбір відповідей
        </h2>

        <div className="space-y-6">
          {test.questions.map((question, index) => {
            const ans = answerByQuestionId.get(question.id);
            const userText =
              ans && ans.selectedAnswers.length > 0
                ? ans.selectedAnswers.join(", ")
                : "— (немає відповіді)";

            return (
              <article
                key={question.id}
                className={`rounded-2xl border bg-white p-6 shadow-sm ${
                  ans?.isCorrect
                    ? "border-emerald-200"
                    : "border-rose-200"
                }`}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-400">
                      Питання {index + 1}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold text-slate-900">
                      {question.text}
                    </h3>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                      {getQuestionTypeLabel(question.type)}
                    </span>
                    <span
                      className={`text-xs font-bold uppercase ${
                        ans?.isCorrect ? "text-emerald-600" : "text-rose-600"
                      }`}>
                      {ans?.isCorrect ? "Вірно" : "Невірно"}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 text-sm">
                  <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                    <p className="font-medium text-slate-600">Твоя відповідь</p>
                    <p className="mt-1 text-slate-900">{userText}</p>
                  </div>

                  {!ans?.isCorrect ? (
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3">
                      <p className="font-medium text-emerald-800">
                        Правильна відповідь
                      </p>
                      <p className="mt-1 text-emerald-900">
                        {question.correctAnswers.join(", ")}
                      </p>
                    </div>
                  ) : null}

                  {question.explanation ? (
                    <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3">
                      <p className="font-medium text-amber-800">Пояснення</p>
                      <p className="mt-1 text-amber-900">
                        {question.explanation}
                      </p>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
