import { Question } from "@/types/test";

type QuestionPreviewCardProps = {
  question: Question;
  index: number;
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

export function QuestionPreviewCard({
  question,
  index,
}: QuestionPreviewCardProps) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-400">
            Питання {index + 1}
          </p>
          <h3 className="mt-1 text-lg font-semibold leading-7 text-slate-900">
            {question.text}
          </h3>
        </div>

        <span className="inline-flex items-center rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 ring-1 ring-inset ring-violet-200">
          {getQuestionTypeLabel(question.type)}
        </span>
      </div>

      {question.options?.length > 0 ? (
        <div className="mb-5 space-y-2">
          <p className="text-sm font-medium text-slate-700">
            Варіанти відповіді
          </p>

          <ul className="space-y-2">
            {question.options.map((option, optionIndex) => {
              const isCorrect = question.correctAnswers.includes(option);

              return (
                <li
                  key={`${question.id}-${optionIndex}`}
                  className={`rounded-xl border px-4 py-3 text-sm ${
                    isCorrect
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}>
                  <span className="font-medium">{option}</span>
                  {isCorrect ? (
                    <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                      правильна
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {question.type === "short_answer" ? (
        <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 p-4">
          <p className="text-sm font-medium text-sky-800">
            Правильна відповідь
          </p>
          <p className="mt-2 text-sm text-sky-900">
            {question.correctAnswers.join(", ")}
          </p>
        </div>
      ) : null}

      {question.explanation ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-medium text-amber-800">Пояснення</p>
          <p className="mt-2 text-sm leading-6 text-amber-900">
            {question.explanation}
          </p>
        </div>
      ) : null}
    </article>
  );
}
