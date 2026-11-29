"use client";

import type { AttemptProgressDatum } from "@/lib/results/attempts-chart-series";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type AttemptsProgressChartProps = {
  title: string;
  description?: string;
  data: AttemptProgressDatum[];
  /** Без власної «картки» — зовнішній контейнер уже оформлений */
  bare?: boolean;
};

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: AttemptProgressDatum }[];
}) {
  if (!active || !payload?.length) {
    return null;
  }
  const p = payload[0]!.payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="font-semibold text-slate-900">{p.tooltipTitle}</p>
      <ul className="mt-1 space-y-0.5 text-slate-600">
        {p.meta.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function AttemptsProgressChart({
  title,
  description,
  data,
  bare = false,
}: AttemptsProgressChartProps) {
  const shell = bare
    ? ""
    : "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm";

  if (data.length < 2) {
    return (
      <div className={shell || "space-y-2"}>
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        {description ? (
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        ) : null}
        <p className="mt-4 text-sm text-slate-600">
          Потрібно щонайменше дві збережені спроби, щоб побачити динаміку.
        </p>
      </div>
    );
  }

  return (
    <div className={shell || "space-y-2"}>
      <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
      {description ? (
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      ) : null}
      <div className="mt-6 h-72 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200" />
            <XAxis
              dataKey="x"
              tick={{ fontSize: 12, fill: "#64748b" }}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              width={36}
              tick={{ fontSize: 12, fill: "#64748b" }}
              tickLine={false}
              axisLine={false}
              label={{
                value: "%",
                angle: 0,
                position: "insideTopLeft",
                fill: "#64748b",
                fontSize: 12,
              }}
            />
            <Tooltip content={<ChartTooltip />} />
            <Line
              type="monotone"
              dataKey="percentage"
              name="Відсоток правильних"
              stroke="#7c3aed"
              strokeWidth={2}
              dot={{ r: 4, fill: "#7c3aed", strokeWidth: 0 }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Вісь Y — відсоток правильних відповідей; вісь X — порядок спроб у часі
        (від найранішої до найпізнішої).
      </p>
    </div>
  );
}
