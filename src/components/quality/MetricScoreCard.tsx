import type { MetricStatus } from "@/lib/quality/types";
import { MetricStatusBadge } from "./QualityBadges";
import { displayStatus, formatScore } from "./quality-labels";

type MetricScoreCardProps = {
  symbol: string;
  label: string;
  hint: string;
  status: MetricStatus | "not_applicable";
  value: number | null;
  /** Пояснення, чому значення недоступне */
  unavailableText?: string;
};

export function MetricScoreCard({ symbol, label, hint, status, value, unavailableText }: MetricScoreCardProps) {
  const shown = displayStatus(status);
  const percent = shown === "ok" && typeof value === "number" ? Math.round(Math.min(1, Math.max(0, value)) * 100) : 0;

  return (
    <div className="flex flex-col rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-base font-bold text-slate-900">{symbol}</p>
          <p className="mt-0.5 text-sm font-medium text-slate-800">{label}</p>
        </div>
        <MetricStatusBadge status={status} />
      </div>

      <p className={`mt-4 text-[32px] font-bold leading-none tracking-tight ${shown === "ok" ? "text-slate-900" : "text-slate-500"}`}>
        {shown === "ok" ? formatScore(value) : "N/A"}
      </p>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200 ring-1 ring-inset ring-slate-300">
        <div className="h-full rounded-full bg-slate-900" style={{ width: `${percent}%` }} />
      </div>

      <p className="mt-3 text-sm leading-5 text-slate-700">
        {shown === "ok" ? hint : unavailableText ?? hint}
      </p>
    </div>
  );
}
