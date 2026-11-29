"use client";

import {
  optionIndexToken,
  parseOptionIndexToken,
} from "@/lib/test-option-index-tokens";
import { Question, QuestionType } from "@/types/test";

type CreateQuestionFormCardProps = {
  question: Question;
  index: number;
  onChange: (updatedQuestion: Question) => void;
  onRemove: () => void;
  hideRemoveQuestion?: boolean;
  onRegenerate?: () => void;
  regenerateLoading?: boolean;
  regenerateDisabled?: boolean;
};

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: "single_choice", label: "Одиночний вибір" },
  { value: "multiple_choice", label: "Множинний вибір" },
  { value: "true_false", label: "Правда / Неправда" },
  { value: "short_answer", label: "Коротка відповідь" },
];

export function CreateQuestionFormCard({
  question,
  index,
  onChange,
  onRemove,
  hideRemoveQuestion = false,
  onRegenerate,
  regenerateLoading = false,
  regenerateDisabled = false,
}: CreateQuestionFormCardProps) {
  const updateField = <K extends keyof Question>(
    field: K,
    value: Question[K],
  ) => {
    onChange({
      ...question,
      [field]: value,
    });
  };

  const handleOptionChange = (optionIndex: number, value: string) => {
    const updatedOptions = [...question.options];
    updatedOptions[optionIndex] = value;
    updateField("options", updatedOptions);
  };

  const addOption = () => {
    updateField("options", [...question.options, ""]);
  };

  const removeOption = (optionIndex: number) => {
    const updatedOptions = question.options.filter(
      (_, i) => i !== optionIndex,
    );
    const updatedCorrectAnswers = question.correctAnswers
      .map((a) => parseOptionIndexToken(a))
      .filter((i): i is number => i !== null && i !== optionIndex)
      .map((i) => optionIndexToken(i > optionIndex ? i - 1 : i));

    onChange({
      ...question,
      options: updatedOptions,
      correctAnswers: updatedCorrectAnswers,
    });
  };

  const toggleCorrectAnswer = (optionIndex: number) => {
    const token = optionIndexToken(optionIndex);

    if (question.type === "single_choice" || question.type === "true_false") {
      updateField("correctAnswers", [token]);
      return;
    }

    const exists = question.correctAnswers.includes(token);

    if (exists) {
      updateField(
        "correctAnswers",
        question.correctAnswers.filter((answer) => answer !== token),
      );
    } else {
      updateField("correctAnswers", [...question.correctAnswers, token]);
    }
  };

  const handleQuestionTypeChange = (value: QuestionType) => {
    if (value === "true_false") {
      onChange({
        ...question,
        type: value,
        options: ["true", "false"],
        correctAnswers: [optionIndexToken(0)],
      });
      return;
    }

    if (value === "short_answer") {
      onChange({
        ...question,
        type: value,
        options: [],
        correctAnswers: [""],
      });
      return;
    }

    onChange({
      ...question,
      type: value,
      options:
        question.options.length > 0 ? question.options : ["", "", "", ""],
      correctAnswers: [],
    });
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-400">
            Питання {index + 1}
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            Налаштування питання
          </h3>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {onRegenerate ? (
            <button
              type="button"
              onClick={onRegenerate}
              disabled={regenerateDisabled || regenerateLoading}
              className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-medium text-violet-800 transition hover:bg-violet-100 disabled:opacity-60">
              {regenerateLoading ? "Генерація…" : "Перегенерувати"}
            </button>
          ) : null}
          {hideRemoveQuestion ? null : (
            <button
              type="button"
              onClick={onRemove}
              className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100">
              Видалити
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5">
        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">
            Тип питання
          </label>
          <select
            value={question.type}
            onChange={(e) =>
              handleQuestionTypeChange(e.target.value as QuestionType)
            }
            className="w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200">
            {QUESTION_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">
            Текст питання
          </label>
          <textarea
            value={question.text}
            onChange={(e) => updateField("text", e.target.value)}
            rows={3}
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
            placeholder="Введи текст питання"
          />
        </div>

        {question.type !== "short_answer" ? (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <label className="block text-sm font-medium text-slate-700">
                Варіанти відповідей
              </label>

              {question.type !== "true_false" ? (
                <button
                  type="button"
                  onClick={addOption}
                  className="cursor-pointer text-sm font-medium text-slate-700 hover:text-slate-900">
                  + Додати варіант
                </button>
              ) : null}
            </div>

            <div className="space-y-3">
              {question.options.map((option, optionIndex) => {
                const token = optionIndexToken(optionIndex);
                const isCorrect =
                  question.type === "multiple_choice"
                    ? question.correctAnswers.includes(token)
                    : question.correctAnswers[0] === token;

                return (
                  <div
                    key={`${question.id}-option-${optionIndex}`}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center">
                      <input
                        type="text"
                        value={option}
                        disabled={question.type === "true_false"}
                        onChange={(e) =>
                          handleOptionChange(optionIndex, e.target.value)
                        }
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200 disabled:bg-slate-100 disabled:text-slate-500"
                        placeholder={`Варіант ${optionIndex + 1}`}
                      />

                      <div className="flex items-center gap-3">
                        <label className="inline-flex cursor-pointer select-none items-center gap-2 text-sm text-slate-700">
                          <input
                            type={
                              question.type === "multiple_choice"
                                ? "checkbox"
                                : "radio"
                            }
                            name={`correct-${question.id}`}
                            value={String(optionIndex)}
                            checked={isCorrect}
                            onChange={() =>
                              toggleCorrectAnswer(optionIndex)
                            }
                            className="h-4 w-4 cursor-pointer"
                          />
                          Правильна
                        </label>

                        {question.type !== "true_false" ? (
                          <button
                            type="button"
                            onClick={() => removeOption(optionIndex)}
                            className="cursor-pointer text-sm font-medium text-rose-600 hover:text-rose-700">
                            Видалити
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Правильна відповідь
            </label>
            <input
              type="text"
              value={question.correctAnswers[0] || ""}
              onChange={(e) => updateField("correctAnswers", [e.target.value])}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              placeholder="Введи правильну коротку відповідь"
            />
          </div>
        )}

        <div>
          <label className="mb-2 block text-sm font-medium text-slate-700">
            Пояснення
          </label>
          <textarea
            value={question.explanation || ""}
            onChange={(e) => updateField("explanation", e.target.value)}
            rows={3}
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
            placeholder="Пояснення до правильної відповіді"
          />
        </div>
      </div>
    </article>
  );
}
