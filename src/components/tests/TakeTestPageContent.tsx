"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getTestById } from "@/services/tests.service";
import { submitTest } from "@/services/results.service";
import {
  optionIndexToken,
  optionTokensToAnswerStrings,
} from "@/lib/test-option-index-tokens";
import { testDisplayTopic } from "@/lib/tests/test-display-name";
import type { Question, Test } from "@/types/test";

type TakeTestPageContentProps = {
  testId: string;
};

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

export function TakeTestPageContent({ testId }: TakeTestPageContentProps) {
  const router = useRouter();
  const startedAtRef = useRef<number | null>(null);

  const [test, setTest] = useState<Test | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [answersByQuestionId, setAnswersByQuestionId] = useState<
    Record<string, string[]>
  >({});
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [finishClickBlocked, setFinishClickBlocked] = useState(false);
  const prevQuestionIndexRef = useRef<number | null>(null);

  useEffect(() => {
    async function loadTest() {
      try {
        setIsLoading(true);
        setError("");

        const data = await getTestById(testId);
        setTest(data);
        startedAtRef.current = Date.now();

        const initial: Record<string, string[]> = {};
        for (const q of data.questions) {
          initial[q.id] = q.type === "short_answer" ? [""] : [];
        }
        setAnswersByQuestionId(initial);
        prevQuestionIndexRef.current = null;
        setFinishClickBlocked(false);
        setCurrentQuestionIndex(0);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Не вдалося завантажити тест";
        setError(message);
      } finally {
        setIsLoading(false);
      }
    }

    loadTest();
  }, [testId]);

  useEffect(() => {
    const prev = prevQuestionIndexRef.current;
    prevQuestionIndexRef.current = currentQuestionIndex;
    const n = test?.questions.length ?? 0;
    if (n <= 1) {
      return;
    }
    if (
      prev !== null &&
      prev === n - 2 &&
      currentQuestionIndex === n - 1
    ) {
      setFinishClickBlocked(true);
      const id = window.setTimeout(() => setFinishClickBlocked(false), 450);
      return () => window.clearTimeout(id);
    }
  }, [currentQuestionIndex, test?.questions.length]);

  const setSingleAnswer = (questionId: string, optionIndex: number) => {
    setAnswersByQuestionId((prev) => ({
      ...prev,
      [questionId]: [optionIndexToken(optionIndex)],
    }));
  };

  const toggleMultipleAnswer = (questionId: string, optionIndex: number) => {
    const token = optionIndexToken(optionIndex);
    setAnswersByQuestionId((prev) => {
      const current = prev[questionId] ?? [];
      const has = current.includes(token);
      const next = has
        ? current.filter((o) => o !== token)
        : [...current, token];
      return { ...prev, [questionId]: next };
    });
  };

  const setShortAnswer = (questionId: string, value: string) => {
    setAnswersByQuestionId((prev) => ({
      ...prev,
      [questionId]: [value],
    }));
  };

  const submitAnswers = async () => {
    if (!test || isSubmitting || finishClickBlocked) {
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");

      const answers = test.questions.map((q) => ({
        questionId: q.id,
        selectedAnswers: optionTokensToAnswerStrings(
          q,
          answersByQuestionId[q.id] ?? [],
        ),
      }));

      const timeSpentSeconds =
        startedAtRef.current != null
          ? Math.max(
              0,
              Math.floor((Date.now() - startedAtRef.current) / 1000),
            )
          : 0;

      const res = await submitTest(test._id, {
        answers,
        timeSpent: timeSpentSeconds,
      });

      router.push(`/results/${res.resultId}`);
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося надіслати відповіді";
      setError(message);
      setIsSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!test) {
      return;
    }
    const n = test.questions.length;
    const idx =
      n > 0
        ? Math.min(Math.max(currentQuestionIndex, 0), n - 1)
        : 0;
    if (idx === n - 1 && !finishClickBlocked && !isSubmitting) {
      void submitAnswers();
    }
  };

  const answeredCount = useMemo(() => {
    if (!test) {
      return 0;
    }
    return test.questions.filter((q) => {
      const sel = answersByQuestionId[q.id] ?? [];
      if (q.type === "short_answer") {
        return (sel[0] ?? "").trim().length > 0;
      }
      return sel.length > 0;
    }).length;
  }, [test, answersByQuestionId]);

  const totalQuestions = test?.questions.length ?? 0;
  const safeCurrentIndex =
    totalQuestions > 0
      ? Math.min(Math.max(currentQuestionIndex, 0), totalQuestions - 1)
      : 0;
  const currentQuestion = test?.questions[safeCurrentIndex] ?? null;
  const progressPercent =
    totalQuestions > 0
      ? Math.round(((safeCurrentIndex + 1) / totalQuestions) * 100)
      : 0;

  const goToPrevQuestion = () => {
    setCurrentQuestionIndex((prev) => Math.max(0, prev - 1));
  };

  const goToNextQuestion = () => {
    setCurrentQuestionIndex((prev) =>
      totalQuestions > 0 ? Math.min(totalQuestions - 1, prev + 1) : prev,
    );
  };

  if (isLoading) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-8 h-40 animate-pulse rounded-3xl bg-slate-200" />
          <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 h-4 w-36 animate-pulse rounded bg-slate-200" />
            <div className="h-1.5 w-full animate-pulse rounded-full bg-slate-200" />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 h-4 w-32 animate-pulse rounded bg-slate-200" />
            <div className="mb-6 h-7 max-w-lg animate-pulse rounded bg-slate-200" />
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-12 animate-pulse rounded-xl bg-slate-100"
                />
              ))}
            </div>
          </div>
          <div className="sticky bottom-4 mt-6 flex justify-between gap-3 pb-2">
            <div className="h-12 w-28 animate-pulse rounded-2xl bg-slate-200" />
            <div className="h-12 w-36 animate-pulse rounded-2xl bg-slate-300" />
          </div>
        </div>
      </section>
    );
  }

  if (error && !test) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-rose-200 bg-white p-10 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-slate-900">
              Не вдалося відкрити тест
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

  if (!test) {
    return null;
  }

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 p-8 text-white shadow-xl">
          <Link
            href={`/tests/${test._id}`}
            className="inline-flex cursor-pointer text-sm text-slate-300 hover:text-white">
            ← Назад до тесту
          </Link>
          <h1 className="mt-4 text-2xl font-bold sm:text-3xl">
            {testDisplayTopic(test)}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            Відповіли на {answeredCount} з {test.questions.length} питань
          </p>
        </div>

        {error ? (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleFormSubmit} className="space-y-6">
          {currentQuestion ? (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-2 flex items-center justify-between text-sm text-slate-500">
                  <span>
                    Питання {safeCurrentIndex + 1} з {totalQuestions}
                  </span>
                  <span>{progressPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-violet-600 transition-all"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-400">
                      Питання {safeCurrentIndex + 1}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900">
                      {currentQuestion.text}
                    </h2>
                  </div>
                  <span className="inline-flex rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 ring-1 ring-inset ring-violet-200">
                    {getQuestionTypeLabel(currentQuestion.type)}
                  </span>
                </div>

                {(() => {
                  const selected = answersByQuestionId[currentQuestion.id] ?? [];

                  return (
                    <>
                      {currentQuestion.type === "short_answer" ? (
                        <input
                          type="text"
                          value={selected[0] ?? ""}
                          onChange={(e) =>
                            setShortAnswer(currentQuestion.id, e.target.value)
                          }
                          className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 outline-none ring-slate-900 focus:ring-2"
                          placeholder="Твоя відповідь"
                          autoComplete="off"
                        />
                      ) : null}

                      {(currentQuestion.type === "single_choice" ||
                        currentQuestion.type === "true_false") &&
                      currentQuestion.options.length > 0 ? (
                        <ul className="space-y-2">
                          {currentQuestion.options.map((option, optionIndex) => {
                            const id = `${currentQuestion.id}-opt-${optionIndex}`;
                            const isChecked =
                              selected[0] === optionIndexToken(optionIndex);

                            return (
                              <li key={id}>
                                <label
                                  htmlFor={id}
                                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                                    isChecked
                                      ? "border-violet-300 bg-violet-50 text-violet-900"
                                      : "border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300"
                                  }`}>
                                  <input
                                    id={id}
                                    type="radio"
                                    name={currentQuestion.id}
                                    checked={isChecked}
                                    onChange={() =>
                                      setSingleAnswer(
                                        currentQuestion.id,
                                        optionIndex,
                                      )
                                    }
                                    className="h-4 w-4 border-slate-300 text-violet-600 focus:ring-violet-500"
                                  />
                                  <span>{option}</span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}

                      {currentQuestion.type === "multiple_choice" &&
                      currentQuestion.options.length > 0 ? (
                        <ul className="space-y-2">
                          {currentQuestion.options.map((option, optionIndex) => {
                            const id = `${currentQuestion.id}-cb-${optionIndex}`;
                            const isChecked = selected.includes(
                              optionIndexToken(optionIndex),
                            );

                            return (
                              <li key={id}>
                                <label
                                  htmlFor={id}
                                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                                    isChecked
                                      ? "border-violet-300 bg-violet-50 text-violet-900"
                                      : "border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300"
                                  }`}>
                                  <input
                                    id={id}
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() =>
                                      toggleMultipleAnswer(
                                        currentQuestion.id,
                                        optionIndex,
                                      )
                                    }
                                    className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                                  />
                                  <span>{option}</span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </>
                  );
                })()}
              </article>

              <div className="sticky bottom-4 flex justify-between gap-3 pb-2">
                <button
                  type="button"
                  onClick={goToPrevQuestion}
                  disabled={safeCurrentIndex === 0 || isSubmitting}
                  className="inline-flex min-h-[3rem] min-w-[7.5rem] items-center justify-center rounded-2xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 shadow-lg transition hover:bg-slate-50 disabled:opacity-60">
                  Назад
                </button>

                {safeCurrentIndex === totalQuestions - 1 ? (
                  <button
                    type="button"
                    onClick={() => void submitAnswers()}
                    disabled={
                      isSubmitting || finishClickBlocked
                    }
                    title={
                      finishClickBlocked
                        ? "Зачекай мить після переходу на останнє питання"
                        : undefined
                    }
                    className="inline-flex min-h-[3rem] min-w-[12.5rem] items-center justify-center rounded-2xl bg-slate-900 px-8 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-slate-800 disabled:opacity-60">
                    {isSubmitting
                      ? "Надсилання..."
                      : finishClickBlocked
                        ? "Зачекай…"
                        : "Завершити тест"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={goToNextQuestion}
                    disabled={isSubmitting}
                    className="inline-flex min-h-[3rem] min-w-[12.5rem] items-center justify-center rounded-2xl bg-slate-900 px-8 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-slate-800 disabled:opacity-60">
                    Далі
                  </button>
                )}
              </div>
            </>
          ) : null}
        </form>
      </div>
    </section>
  );
}
