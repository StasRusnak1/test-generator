"use client";

import Link from "next/link";
import { testDisplayTopic } from "@/lib/tests/test-display-name";
import { Test } from "@/types/test";

type TestCardProps = {
  test: Test;
};

function getDifficultyLabel(difficulty: Test["difficulty"]) {
  switch (difficulty) {
    case "easy":
      return "Легкий";
    case "medium":
      return "Середній";
    case "hard":
      return "Складний";
    default:
      return difficulty;
  }
}

function getDifficultyClasses(difficulty: Test["difficulty"]) {
  switch (difficulty) {
    case "easy":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "medium":
      return "bg-amber-50 text-amber-700 ring-amber-200";
    case "hard":
      return "bg-rose-50 text-rose-700 ring-rose-200";
    default:
      return "bg-slate-50 text-slate-700 ring-slate-200";
  }
}

function getSourceLabel(sourceType: Test["sourceType"]) {
  return sourceType === "ai" ? "AI" : "Ручний";
}

function formatDate(dateString: string) {
  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(dateString));
}

export function TestCard({ test }: TestCardProps) {
  return (
    <article className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold text-slate-900">
            {testDisplayTopic(test)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${getDifficultyClasses(
              test.difficulty,
            )}`}>
            {getDifficultyLabel(test.difficulty)}
          </span>

          <span className="inline-flex items-center rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700 ring-1 ring-inset ring-sky-200">
            {getSourceLabel(test.sourceType)}
          </span>
        </div>
      </div>

      {test.description ? (
        <p className="mb-5 line-clamp-2 text-sm leading-6 text-slate-600">
          {test.description}
        </p>
      ) : (
        <p className="mb-5 text-sm italic text-slate-400">
          Опис для цього тесту відсутній
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-600 sm:grid-cols-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-400">
            Кількість питань
          </p>
          <p className="mt-1 font-semibold text-slate-800">
            {test.questionCount}
          </p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-slate-400">
            Типи питань
          </p>
          <p className="mt-1 font-semibold text-slate-800">
            {test.questionTypes.length}
          </p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-slate-400">
            Створено
          </p>
          <p className="mt-1 font-semibold text-slate-800">
            {formatDate(test.createdAt)}
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <Link
          href={`/tests/${test._id}`}
          className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800">
          Переглянути
        </Link>

        <Link
          href={`/tests/${test._id}/take`}
          className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
          Пройти тест
        </Link>
      </div>
    </article>
  );
}
