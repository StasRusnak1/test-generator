"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSectionPresets } from "@/hooks/useSectionPresets";
import {
  mergeSectionOptionLists,
  uniqueSortedSectionsFromTests,
} from "@/lib/tests/test-section";
import { createTest, getTests } from "@/services/tests.service";
import {
  CreateTestPayload,
  Difficulty,
  Question,
  QuestionType,
  Test,
} from "@/types/test";
import { optionTokensToAnswerStrings } from "@/lib/test-option-index-tokens";
import { CreateQuestionFormCard } from "./CreateQuestionFormCard";
import {
  INITIAL_SECTION_FORM,
  resolveSectionForm,
  TestSectionFields,
  type SectionFormState,
} from "./TestSectionFields";

const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: "easy", label: "Легкий" },
  { value: "medium", label: "Середній" },
  { value: "hard", label: "Складний" },
];

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: "single_choice", label: "Одиночний вибір" },
  { value: "multiple_choice", label: "Множинний вибір" },
  { value: "true_false", label: "Правда / Неправда" },
  { value: "short_answer", label: "Коротка відповідь" },
];

function createEmptyQuestion(index: number): Question {
  return {
    id: `q_${Date.now()}_${index}`,
    type: "single_choice",
    text: "",
    options: ["", "", "", ""],
    correctAnswers: [],
    explanation: "",
  };
}

export function CreateTestPageContent() {
  const router = useRouter();

  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [questionTypes, setQuestionTypes] = useState<string[]>([
    "single_choice",
  ]);
  const [questions, setQuestions] = useState<Question[]>([
    createEmptyQuestion(0),
  ]);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [existingTests, setExistingTests] = useState<Test[]>([]);
  const [sectionForm, setSectionForm] =
    useState<SectionFormState>(INITIAL_SECTION_FORM);
  const { presets: sectionPresets } = useSectionPresets();

  useEffect(() => {
    async function load() {
      try {
        const data = await getTests();
        setExistingTests(data);
      } catch {
        setExistingTests([]);
      }
    }
    void load();
  }, []);

  const existingSections = useMemo(
    () =>
      mergeSectionOptionLists(
        uniqueSortedSectionsFromTests(existingTests),
        sectionPresets,
      ),
    [existingTests, sectionPresets],
  );

  const questionCount = questions.length;

  const canSubmit = useMemo(() => {
    return (
      topic.trim() &&
      questionTypes.length > 0 &&
      questions.length > 0
    );
  }, [topic, questionTypes, questions]);

  const toggleQuestionType = (type: QuestionType) => {
    setQuestionTypes((prev) =>
      prev.includes(type)
        ? prev.filter((item) => item !== type)
        : [...prev, type],
    );
  };

  const addQuestion = () => {
    setQuestions((prev) => [...prev, createEmptyQuestion(prev.length)]);
  };

  const updateQuestion = (questionIndex: number, updatedQuestion: Question) => {
    setQuestions((prev) =>
      prev.map((question, index) =>
        index === questionIndex ? updatedQuestion : question,
      ),
    );
  };

  const removeQuestion = (questionIndex: number) => {
    setQuestions((prev) => prev.filter((_, index) => index !== questionIndex));
  };

  const validateQuestions = () => {
    for (const question of questions) {
      if (!question.text.trim()) {
        return "У кожного питання має бути текст.";
      }

      if (question.type === "short_answer") {
        if (!question.correctAnswers[0]?.trim()) {
          return "Для питання з короткою відповіддю потрібно вказати правильну відповідь.";
        }
      } else {
        const nonEmptyOptions = question.options.filter((option) =>
          option.trim(),
        );

        if (nonEmptyOptions.length < 2) {
          return "Кожне тестове питання повинно мати щонайменше 2 варіанти відповіді.";
        }

        if (question.correctAnswers.length === 0) {
          return "Для кожного питання потрібно позначити правильну відповідь.";
        }

        const resolved = optionTokensToAnswerStrings(
          question,
          question.correctAnswers,
        ).map((s) => s.trim());

        if (resolved.length === 0 || resolved.some((s) => !s)) {
          return "Познач правильні відповіді серед варіантів із заповненим текстом.";
        }
      }
    }

    return "";
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    setError("");

    const validationError = validateQuestions();

    if (!canSubmit) {
      setError("Заповни назву, тему та додай хоча б одне питання.");
      return;
    }

    if (validationError) {
      setError(validationError);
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
      setError("Обери розділ зі списку або вкажи назву нового розділу.");
      return;
    }

    const resolvedSection = resolveSectionForm(sectionForm);

    const topicTrimmed = topic.trim();
    const payload: CreateTestPayload = {
      title: topicTrimmed,
      topic: topicTrimmed,
      section: resolvedSection,
      description: description.trim(),
      difficulty,
      questionTypes,
      questionCount,
      questions: questions.map((question) => ({
        ...question,
        text: question.text.trim(),
        options: question.options.map((option) => option.trim()),
        correctAnswers:
          question.type === "short_answer"
            ? question.correctAnswers.map((a) => a.trim())
            : optionTokensToAnswerStrings(
                question,
                question.correctAnswers,
              ).map((a) => a.trim()),
        explanation: question.explanation?.trim() || "",
      })),
      sourceType: "manual",
    };

    try {
      setIsSubmitting(true);
      const createdTest = await createTest(payload);
      router.push(`/tests/${createdTest._id}`);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося створити тест";
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 p-8 text-white shadow-xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <Link
                  href="/tests"
                  className="cursor-pointer text-slate-300 transition hover:text-white">
                  ← Назад до списку тестів
                </Link>
                <Link
                  href="/tests/create/ai"
                  className="cursor-pointer text-slate-300 transition hover:text-white">
                  Створити з ШІ
                </Link>
              </div>

              <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
                Створення нового тесту
              </h1>

              <p className="mt-3 text-sm leading-6 text-slate-300 sm:text-base">
                Створи тест вручну, додай питання, правильні відповіді та
                пояснення.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold text-slate-900">
              Основна інформація
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Вкажи загальні параметри тесту
            </p>

            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Тема
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                  placeholder="Наприклад: Основи React для джуніорів"
                />
              </div>

              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                <TestSectionFields
                  value={sectionForm}
                  onChange={setSectionForm}
                  existingSections={existingSections}
                  disabled={isSubmitting}
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Опис
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                  placeholder="Короткий опис тесту або його призначення"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Складність
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                  className="w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200">
                  {DIFFICULTY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Кількість питань
                </label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
                  {questionCount}
                </div>
              </div>
            </div>

            <div className="mt-6">
              <label className="mb-3 block text-sm font-medium text-slate-700">
                Типи питань у тесті
              </label>

              <div className="flex flex-wrap gap-3">
                {QUESTION_TYPE_OPTIONS.map((option) => {
                  const isActive = questionTypes.includes(option.value);

                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => toggleQuestionType(option.value)}
                      className={`cursor-pointer rounded-full px-4 py-2 text-sm font-medium transition ${
                        isActive
                          ? "bg-slate-900 text-white"
                          : "border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                      }`}>
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">
                  Питання
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Додай і налаштуй питання майбутнього тесту
                </p>
              </div>

              <button
                type="button"
                onClick={addQuestion}
                className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800">
                + Додати питання
              </button>
            </div>
          </div>

          <div className="grid gap-6">
            {questions.map((question, index) => (
              <CreateQuestionFormCard
                key={question.id}
                question={question}
                index={index}
                onChange={(updatedQuestion) =>
                  updateQuestion(index, updatedQuestion)
                }
                onRemove={() => removeQuestion(index)}
              />
            ))}
          </div>

          {error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
              {error}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60">
              {isSubmitting ? "Збереження..." : "Зберегти тест"}
            </button>

            <Link
              href="/tests"
              className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-slate-300 bg-white px-6 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
              Скасувати
            </Link>
          </div>
        </form>
      </div>
    </section>
  );
}
