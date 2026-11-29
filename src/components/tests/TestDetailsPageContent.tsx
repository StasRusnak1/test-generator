"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { aiGeneratedQuestionsToFormState } from "@/lib/ai/ai-draft-to-form-questions";
import { optionTokensToAnswerStrings } from "@/lib/test-option-index-tokens";
import { AttemptsProgressChart } from "@/components/results/AttemptsProgressChart";
import { buildAttemptSeriesForTest } from "@/lib/results/attempts-chart-series";
import { useSectionPresets } from "@/hooks/useSectionPresets";
import { testDisplayTopic } from "@/lib/tests/test-display-name";
import {
  mergeSectionOptionLists,
  uniqueSortedSectionsFromTests,
} from "@/lib/tests/test-section";
import { getResults } from "@/services/results.service";
import { deleteTest, getTestById, getTests, updateTest } from "@/services/tests.service";
import type { ResultListItem } from "@/types/results";
import type { CreateTestPayload, Question, Test } from "@/types/test";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { QualityAnalysisSection } from "@/components/quality/QualityAnalysisSection";
import { CreateQuestionFormCard } from "./CreateQuestionFormCard";
import { QuestionPreviewCard } from "./QuestionPreviewCard";
import {
  INITIAL_SECTION_FORM,
  resolveSectionForm,
  TestSectionFields,
  type SectionFormState,
} from "./TestSectionFields";

type TestDetailsPageContentProps = {
  testId: string;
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
  return sourceType === "ai" ? "За допомогою ШІ" : "Вручну";
}

function formatDate(dateString: string) {
  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(dateString));
}

function questionFormToApiPayload(question: Question): Question {
  return {
    ...question,
    text: question.text.trim(),
    options: question.options.map((o) => o.trim()),
    correctAnswers:
      question.type === "short_answer"
        ? question.correctAnswers.map((a) => a.trim())
        : optionTokensToAnswerStrings(
            question,
            question.correctAnswers,
          ).map((a) => a.trim()),
    explanation: question.explanation?.trim() ?? "",
  };
}

function validateQuestionForSave(question: Question): string {
  if (!question.text.trim()) {
    return "У питання має бути текст.";
  }

  if (question.type === "short_answer") {
    if (!question.correctAnswers[0]?.trim()) {
      return "Вкажи правильну коротку відповідь.";
    }
    return "";
  }

  const nonEmptyOptions = question.options.filter((o) => o.trim());
  if (nonEmptyOptions.length < 2) {
    return "Потрібно щонайменше 2 варіанти відповіді.";
  }
  if (question.correctAnswers.length === 0) {
    return "Познач правильну відповідь.";
  }
  const resolved = optionTokensToAnswerStrings(
    question,
    question.correctAnswers,
  ).map((s) => s.trim());
  if (resolved.length === 0 || resolved.some((s) => !s)) {
    return "Правильні відповіді мають збігатися з варіантами.";
  }
  return "";
}

function testToApiPayload(
  test: Test,
  overrides: Partial<CreateTestPayload> = {},
): CreateTestPayload {
  return {
    title: test.title.trim(),
    topic: test.topic.trim(),
    description: (test.description ?? "").trim(),
    difficulty: test.difficulty,
    questionTypes: test.questionTypes,
    questionCount: test.questionCount,
    questions: test.questions,
    sourceType: test.sourceType,
    section: (test.section ?? "").trim(),
    ...overrides,
  };
}

export function TestDetailsPageContent({
  testId,
}: TestDetailsPageContentProps) {
  const router = useRouter();

  const [test, setTest] = useState<Test | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [error, setError] = useState("");

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(
    null,
  );
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);
  const [resultItems, setResultItems] = useState<ResultListItem[]>([]);
  const [allTests, setAllTests] = useState<Test[]>([]);
  const [sectionForm, setSectionForm] =
    useState<SectionFormState>(INITIAL_SECTION_FORM);
  const [isSavingSection, setIsSavingSection] = useState(false);
  const { presets: sectionPresets } = useSectionPresets();

  useEffect(() => {
    async function loadResults() {
      try {
        const data = await getResults();
        setResultItems(data);
      } catch {
        setResultItems([]);
      }
    }
    void loadResults();
  }, [testId]);

  const attemptSeries = useMemo(
    () => buildAttemptSeriesForTest(testId, resultItems),
    [testId, resultItems],
  );

  useEffect(() => {
    async function loadAllTests() {
      try {
        const data = await getTests();
        setAllTests(data);
      } catch {
        setAllTests([]);
      }
    }
    void loadAllTests();
  }, []);

  const existingSections = useMemo(() => {
    const fromTests = uniqueSortedSectionsFromTests(allTests);
    const merged = mergeSectionOptionLists(fromTests, sectionPresets);
    const cur = test?.section?.trim();
    if (cur && !merged.includes(cur)) {
      return [...merged, cur].sort((a, b) => a.localeCompare(b, "uk"));
    }
    return merged;
  }, [allTests, sectionPresets, test?.section]);

  const loadedTestId = test?._id;
  const loadedTestSection = test?.section;

  useEffect(() => {
    if (loadedTestId === undefined) {
      return;
    }
    const s = (loadedTestSection ?? "").trim();
    if (!s) {
      setSectionForm(INITIAL_SECTION_FORM);
      return;
    }
    setSectionForm({
      mode: "existing",
      existingKey: s,
      newName: "",
    });
  }, [loadedTestId, loadedTestSection]);

  useEffect(() => {
    async function loadTest() {
      try {
        setIsLoading(true);
        setError("");

        const data = await getTestById(testId);
        setTest(data);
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

  const handleSaveSection = async () => {
    if (!test) {
      return;
    }
    if (sectionForm.mode === "new" && !sectionForm.newName.trim()) {
      setError("Введи назву нового розділу або обери інший режим.");
      return;
    }
    if (
      sectionForm.mode === "existing" &&
      (!sectionForm.existingKey.trim() || existingSections.length === 0)
    ) {
      setError("Обери розділ зі списку.");
      return;
    }
    const section = resolveSectionForm(sectionForm);
    try {
      setIsSavingSection(true);
      setError("");
      const updated = await updateTest(
        test._id,
        testToApiPayload(test, { section }),
      );
      setTest(updated);
      const next = (updated.section ?? "").trim();
      if (!next) {
        setSectionForm(INITIAL_SECTION_FORM);
      } else {
        setSectionForm({
          mode: "existing",
          existingKey: next,
          newName: "",
        });
      }
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося зберегти розділ";
      setError(message);
    } finally {
      setIsSavingSection(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!test) {
      return;
    }

    try {
      setIsDeleting(true);
      setError("");

      await deleteTest(test._id);
      setDeleteDialogOpen(false);
      router.push("/tests");
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося видалити тест";
      setError(message);
      setDeleteDialogOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const startEditQuestion = (index: number) => {
    if (!test) {
      return;
    }
    setError("");
    const raw = test.questions[index];
    if (!raw) {
      return;
    }
    const formState = aiGeneratedQuestionsToFormState([raw])[0];
    setEditingQuestion(formState ?? null);
    setEditingIndex(index);
  };

  const cancelEditQuestion = () => {
    setEditingIndex(null);
    setEditingQuestion(null);
    setError("");
  };

  const saveEditedQuestion = async () => {
    if (!test || editingIndex === null || editingQuestion === null) {
      return;
    }

    const validationError = validateQuestionForSave(editingQuestion);
    if (validationError) {
      setError(validationError);
      return;
    }

    const apiQuestion = questionFormToApiPayload(editingQuestion);
    const nextQuestions = test.questions.map((q, i) =>
      i === editingIndex ? apiQuestion : q,
    );
    const mergedTypes = [
      ...new Set([
        ...test.questionTypes,
        ...nextQuestions.map((q) => q.type),
      ]),
    ];

    try {
      setIsSavingQuestion(true);
      setError("");
      const updated = await updateTest(
        test._id,
        testToApiPayload(test, {
          questionTypes: mergedTypes,
          questionCount: nextQuestions.length,
          questions: nextQuestions,
        }),
      );
      setTest(updated);
      cancelEditQuestion();
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося зберегти зміни";
      setError(message);
    } finally {
      setIsSavingQuestion(false);
    }
  };

  if (isLoading) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="mb-8 h-52 animate-pulse rounded-3xl bg-slate-200" />
          <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-28 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm"
              />
            ))}
          </div>
          <div className="mb-8 h-36 animate-pulse rounded-2xl border border-slate-100 bg-white shadow-sm" />
          <div className="mb-5 h-8 w-48 max-w-full rounded bg-slate-200" />
          <div className="grid gap-6">
            {[0, 1].map((index) => (
              <div
                key={index}
                className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 flex justify-end">
                  <div className="h-9 w-28 rounded-xl bg-slate-200" />
                </div>
                <div className="h-5 w-24 rounded bg-slate-200" />
                <div className="mt-3 h-7 max-w-xl rounded bg-slate-200" />
                <div className="mt-4 h-24 rounded-xl bg-slate-100" />
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error && !test) {
    return (
      <section className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-rose-200 bg-white p-10 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-slate-900">
              Не вдалося відкрити тест
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              {error ||
                "Тест не знайдено або стався збій під час завантаження."}
            </p>

            <Link
              href="/tests"
              className="mt-6 inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800">
              Повернутися до списку тестів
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
      <ConfirmDialog
        open={deleteDialogOpen}
        title="Видалити тест?"
        message={`Тест «${testDisplayTopic(test)}» буде видалено без можливості відновлення.`}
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
        onConfirm={handleConfirmDelete}
      />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 p-8 text-white shadow-xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <Link
                href="/tests"
                className="inline-flex cursor-pointer text-sm text-slate-300 transition hover:text-white">
                ← Назад до списку тестів
              </Link>

              <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
                {testDisplayTopic(test)}
              </h1>

              <p className="mt-3 text-sm leading-6 text-slate-300 sm:text-base">
                {test.description || "Опис для цього тесту відсутній."}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href={`/tests/${test._id}/take`}
                className="inline-flex cursor-pointer items-center justify-center rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100">
                Пройти тест
              </Link>

              <button
                type="button"
                onClick={() => setDeleteDialogOpen(true)}
                disabled={isDeleting}
                className="inline-flex items-center justify-center rounded-2xl border border-rose-300 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60">
                Видалити тест
              </button>
            </div>
          </div>
        </div>

        {error ? (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-slate-400">
              Складність
            </p>
            <div className="mt-2">
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${getDifficultyClasses(
                  test.difficulty,
                )}`}>
                {getDifficultyLabel(test.difficulty)}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-slate-400">
              Джерело
            </p>
            <p className="mt-2 text-base font-semibold text-slate-900">
              {getSourceLabel(test.sourceType)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-slate-400">
              Питань
            </p>
            <p className="mt-2 text-base font-semibold text-slate-900">
              {test.questionCount}
            </p>
          </div>
        </div>

        <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Розділ</h2>
          <p className="mt-1 text-sm text-slate-500">
            Група для «Мої тести» та графіка на «Мої результати».
          </p>
          <div className="mt-4 max-w-xl">
            <TestSectionFields
              value={sectionForm}
              onChange={setSectionForm}
              existingSections={existingSections}
              disabled={isSavingSection || isDeleting}
              withCaption={false}
            />
          </div>
          <button
            type="button"
            onClick={() => void handleSaveSection()}
            disabled={isSavingSection || isDeleting}
            className="mt-4 inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60">
            {isSavingSection ? "Збереження…" : "Зберегти розділ"}
          </button>
        </div>

        <div className="mb-8">
          <AttemptsProgressChart
            title="Динаміка спроб для цього тесту"
            description="Як змінюється відсоток правильних відповідей, коли ти проходиш цей тест кілька разів."
            data={attemptSeries}
          />
        </div>

        <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Додаткова інформація
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Основні метадані тесту
              </p>
            </div>

            <div className="text-sm text-slate-500">
              Створено:{" "}
              <span className="font-medium text-slate-800">
                {formatDate(test.createdAt)}
              </span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {test.questionTypes.map((type) => (
              <span
                key={type}
                className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                {type}
              </span>
            ))}
          </div>
        </div>

        {test.sourceType === "ai" && test.generationRunId ? (
          <div className="mb-8">
            <QualityAnalysisSection runId={test.generationRunId} />
          </div>
        ) : null}

        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Питання тесту</h2>
            <p className="mt-1 text-sm text-slate-500">
              Усього питань: {test.questions.length}
            </p>
          </div>
        </div>

        <div className="grid gap-6">
          {test.questions.map((question, index) => (
            <div key={question.id || `${index}`} className="space-y-3">
              {editingIndex === index && editingQuestion ? (
                <div className="rounded-2xl border-2 border-violet-200 bg-white p-1 shadow-sm">
                  <CreateQuestionFormCard
                    question={editingQuestion}
                    index={index}
                    hideRemoveQuestion
                    onChange={setEditingQuestion}
                    onRemove={() => {}}
                  />
                  <div className="flex flex-wrap gap-3 border-t border-slate-100 px-6 py-4">
                    <button
                      type="button"
                      onClick={saveEditedQuestion}
                      disabled={isSavingQuestion}
                      className="inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60">
                      {isSavingQuestion ? "Збереження..." : "Зберегти зміни"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditQuestion}
                      disabled={isSavingQuestion}
                      className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">
                      Скасувати
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => startEditQuestion(index)}
                      className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50">
                      Редагувати
                    </button>
                  </div>
                  <QuestionPreviewCard
                    question={question}
                    index={index}
                  />
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
