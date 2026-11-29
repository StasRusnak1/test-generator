import type { DistractorDetails, DistractorQuestionResult, MetricResult } from "@/lib/quality/types";
import { UnavailableNote } from "./MetricDetails";
import { SelfEvaluationBadge } from "./QualityBadges";
import { DISTRACTOR_SKIP_TEXT, formatScore, rawQuestionOptions, rawQuestionText } from "./quality-labels";

function JudgeFlag({ value, yes, no }: { value: boolean | null; yes: string; no: string }) {
  if (value === null) {
    return <span className="text-sm font-medium text-slate-600">N/A</span>;
  }
  return value ? (
    <span className="text-sm font-semibold text-emerald-700">✓ {yes}</span>
  ) : (
    <span className="text-sm font-semibold text-rose-700">✗ {no}</span>
  );
}

const COMPONENTS: { key: keyof NonNullable<DistractorQuestionResult["components"]>; label: string }[] = [
  { key: "plausibility", label: "Правдоподібність" },
  { key: "incorrectness", label: "Некоректність" },
  { key: "distinctness", label: "Відмінність" },
  { key: "language", label: "Мова" },
];

function QuestionCard({ result, rawQuestion }: { result: DistractorQuestionResult; rawQuestion: unknown }) {
  const options = rawQuestionOptions(rawQuestion);
  const invalid = result.status === "judge_invalid_output";

  return (
    <li className={`rounded-xl border p-4 ${invalid ? "border-rose-200 bg-rose-50/40" : "border-slate-200"}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-slate-600">Питання {result.questionIndex + 1}</p>
          <p className="mt-1 text-sm font-medium text-slate-900">{rawQuestionText(rawQuestion)}</p>
          <p className="mt-2 text-sm text-emerald-700">
            Правильна відповідь: <span className="font-medium">{options[result.correctOptionIndex] ?? "—"}</span>
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-700">S_distractors(q)</p>
          <p className="text-lg font-bold text-slate-900">{formatScore(result.score)}</p>
        </div>
      </div>

      {invalid ? (
        <p className="mt-3 text-sm text-rose-700">
          Відповідь судді для цього питання непридатна: значення не обчислено.
        </p>
      ) : null}

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-[13px] font-semibold uppercase tracking-wide text-slate-700">
              <th className="py-2 pr-3 font-semibold">Дистрактор</th>
              <th className="py-2 pr-3 font-semibold">Правдоподібність</th>
              <th className="py-2 pr-3 font-semibold">Некоректний</th>
              <th className="py-2 pr-3 font-semibold">Мова</th>
            </tr>
          </thead>
          <tbody>
            {result.distractors.map((d) => (
              <tr key={d.index} className="border-b border-slate-100 last:border-0">
                <td className="py-2 pr-3 text-slate-800">{options[d.index] ?? `Варіант ${d.index + 1}`}</td>
                <td className="py-2 pr-3 font-medium text-slate-900">{formatScore(d.plausibility)}</td>
                <td className="py-2 pr-3">
                  <JudgeFlag value={d.validIncorrect} yes="так" no="може бути правильним" />
                </td>
                <td className="py-2 pr-3">
                  <JudgeFlag value={d.languageOk} yes="коректна" no="некоректна" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {result.components ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {COMPONENTS.map((c) => (
            <div key={c.key} className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-inset ring-slate-200">
              <dt className="text-[13px] font-medium text-slate-700">{c.label}</dt>
              <dd className="text-sm font-semibold text-slate-900">{formatScore(result.components?.[c.key])}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <details className="mt-3">
        <summary className="cursor-pointer text-[13px] font-medium text-slate-600 hover:text-slate-800">
          Технічні деталі судді
        </summary>
        <div className="mt-2 space-y-1 text-[13px] text-slate-600">
          <p>
            Повторно використано: {result.judge.reused ? "так" : "ні"}
            {result.judge.latencyMs !== undefined ? ` · ${Math.round(result.judge.latencyMs)} мс` : ""}
          </p>
          {result.judge.diagnostics.length ? <p>Діагностика: {result.judge.diagnostics.join("; ")}</p> : null}
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-3 text-slate-100">
            {result.judge.rawResponse ?? "(порожня відповідь)"}
          </pre>
        </div>
      </details>
    </li>
  );
}

export function DistractorDetailsView({
  metric,
  rawQuestions,
}: {
  metric: MetricResult<DistractorDetails>;
  rawQuestions: unknown[];
}) {
  const details = metric.details;
  if (!details) {
    return <UnavailableNote metric={metric} />;
  }

  return (
    <div className="space-y-4">
      {details.judgeMatchesGeneratorModel ? (
        <div className="flex flex-col gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 sm:flex-row sm:items-center">
          <SelfEvaluationBadge />
          <span>
            Суддя {details.judge.model} збігається з моделлю-генератором ({details.generatorModel}). Це відома
            методологічна обмеженість: такі результати розглядаються окремо.
          </span>
        </div>
      ) : null}

      {metric.status !== "ok" ? <UnavailableNote metric={metric} /> : null}

      <p className="text-sm text-slate-600">
        Проаналізовано {details.analyzedQuestionCount} з {details.eligibleQuestionCount + details.notAnalyzable.length}{" "}
        питань. Некоректність і мовну якість оцінює фіксований суддя {details.judge.id}; правдоподібність і
        відмінність — ембединги qwen3-embedding@1.
      </p>

      {details.notAnalyzable.length ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Не аналізуються:</p>
          <ul className="mt-1 list-inside list-disc">
            {details.notAnalyzable.map((n) => (
              <li key={n.questionIndex}>
                Питання {n.questionIndex + 1} — {DISTRACTOR_SKIP_TEXT[n.reason] ?? n.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {details.judgeInvalidQuestions.length ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Помилки судді: питання {details.judgeInvalidQuestions.map((i) => i + 1).join(", ")}.
        </p>
      ) : null}

      <ul className="space-y-3">
        {details.perQuestion.map((result) => (
          <QuestionCard key={result.questionIndex} result={result} rawQuestion={rawQuestions[result.questionIndex]} />
        ))}
      </ul>
    </div>
  );
}
