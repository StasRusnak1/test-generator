import type { MetricStatus } from "@/lib/quality/types";
import type { GenerationOutcome } from "@/types/quality";
import { displayStatus, OUTCOME_META, STATUS_META } from "./quality-labels";

export function MetricStatusBadge({ status }: { status: MetricStatus | "not_applicable" | undefined }) {
  const meta = STATUS_META[displayStatus(status)];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold ring-1 ring-inset ${meta.badge}`}>
      {meta.icon ? <span aria-hidden="true" className="mr-1">{meta.icon}</span> : null}
      {meta.label}
    </span>
  );
}

export function OutcomeBadge({ outcome }: { outcome: GenerationOutcome }) {
  const meta = OUTCOME_META[outcome];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold ring-1 ring-inset ${meta.badge}`}>
      {meta.icon ? <span aria-hidden="true" className="mr-1">{meta.icon}</span> : null}
      {meta.label}
    </span>
  );
}

/** Позначка самооцінювання: суддя S_distractors збігається з моделлю-генератором */
export function SelfEvaluationBadge() {
  return (
    <span
      title="Суддя distractor-judge@1 — та сама модель, що згенерувала тест"
      className="inline-flex items-center rounded-full bg-violet-50 px-2.5 py-0.5 text-[13px] font-semibold text-violet-700 ring-1 ring-inset ring-violet-200">
      Самооцінювання
    </span>
  );
}
