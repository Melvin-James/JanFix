import React, { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import type { MonthlyRevenueTrendPoint } from "../../types/adminRevenueTypes";
import { formatPaiseToINR } from "../../../../utils/currency";

interface RevenueTrendChartProps {
  trends: MonthlyRevenueTrendPoint[];
}

export const RevenueTrendChart: React.FC<RevenueTrendChartProps> = ({ trends }) => {
  const [showCumulative, setShowCumulative] = useState(false);

  const chartData = useMemo(() => {
    const enriched = trends.reduce<
      Array<MonthlyRevenueTrendPoint & { cumulativeEarnedPaise: number }>
    >((acc, t) => {
      const prev = acc.length > 0 ? acc[acc.length - 1].cumulativeEarnedPaise : 0;
      return [...acc, { ...t, cumulativeEarnedPaise: prev + t.earnedFeePaise }];
    }, []);
    const maxBarPaise = Math.max(
      1,
      ...enriched.map((t) => Math.max(t.earnedFeePaise, t.potentialFeePaise))
    );
    const maxCumulativePaise = Math.max(
      1,
      enriched.length > 0 ? enriched[enriched.length - 1].cumulativeEarnedPaise : 0
    );
    return { items: enriched, maxBarPaise, maxCumulativePaise };
  }, [trends]);

  const width = Math.max(480, chartData.items.length * 76);
  const height = 220;
  const padLeft = 16;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 34;
  const plotHeight = height - padTop - padBottom;
  const slotWidth =
    chartData.items.length > 0
      ? (width - padLeft - padRight) / chartData.items.length
      : 60;

  const polylinePoints = chartData.items
    .map((item, idx) => {
      const cx = padLeft + slotWidth * idx + slotWidth / 2;
      const ratio = item.cumulativeEarnedPaise / chartData.maxCumulativePaise;
      const cy = padTop + plotHeight * (1 - ratio);
      return `${cx},${cy}`;
    })
    .join(" ");

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-600" />
            <span>Monthly Platform Fee Trends (Asia/Kolkata)</span>
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Earned fees bucketed by goal-reached recognition date; potential fees remain separated in fundraising stage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
            <span className="text-slate-600">Earned Fees</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500" />
            <span className="text-slate-600">Potential Fees</span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={showCumulative}
              onChange={(e) => setShowCumulative(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Show Cumulative Earned Line</span>
          </label>
        </div>
      </div>

      {chartData.items.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">
          No community-funded platform fee records match the selected date range.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-56 min-w-[460px]"
              role="img"
              aria-label="Monthly platform fee trends chart"
            >
              {[0.25, 0.5, 0.75, 1].map((tick) => {
                const y = padTop + plotHeight * (1 - tick);
                return (
                  <line
                    key={tick}
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray="3 3"
                  />
                );
              })}

              {chartData.items.map((item, idx) => {
                const slotStart = padLeft + idx * slotWidth;
                const barWidth = Math.min(22, Math.max(10, slotWidth * 0.28));
                const centerX = slotStart + slotWidth / 2;

                const earnedHeight =
                  (item.earnedFeePaise / chartData.maxBarPaise) * plotHeight;
                const potentialHeight =
                  (item.potentialFeePaise / chartData.maxBarPaise) * plotHeight;

                return (
                  <g key={item.monthKey}>
                    <rect
                      x={centerX - barWidth - 2}
                      y={padTop + plotHeight - earnedHeight}
                      width={barWidth}
                      height={Math.max(0, earnedHeight)}
                      rx={3}
                      fill="#059669"
                    >
                      <title>{`${item.label} Earned: ${formatPaiseToINR(item.earnedFeePaise, { alwaysShowDecimals: true })}`}</title>
                    </rect>
                    <rect
                      x={centerX + 2}
                      y={padTop + plotHeight - potentialHeight}
                      width={barWidth}
                      height={Math.max(0, potentialHeight)}
                      rx={3}
                      fill="#6366f1"
                    >
                      <title>{`${item.label} Potential: ${formatPaiseToINR(item.potentialFeePaise, { alwaysShowDecimals: true })}`}</title>
                    </rect>
                    <text
                      x={centerX}
                      y={height - 10}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#475569"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}

              {showCumulative && chartData.items.length > 1 && (
                <>
                  <polyline
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth="2"
                    points={polylinePoints}
                  />
                  {chartData.items.map((item, idx) => {
                    const cx = padLeft + slotWidth * idx + slotWidth / 2;
                    const cy =
                      padTop +
                      plotHeight *
                        (1 - item.cumulativeEarnedPaise / chartData.maxCumulativePaise);
                    return (
                      <circle key={`pt-${item.monthKey}`} cx={cx} cy={cy} r="3.5" fill="#0f172a">
                        <title>{`Cumulative Earned through ${item.label}: ${formatPaiseToINR(item.cumulativeEarnedPaise, { alwaysShowDecimals: true })}`}</title>
                      </circle>
                    );
                  })}
                </>
              )}
            </svg>
          </div>

          {/* Accessible Data Table */}
          <div className="overflow-x-auto border-t border-slate-100 pt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-4">Month (IST)</th>
                  <th className="py-2 px-3 text-right">Earned Fees</th>
                  <th className="py-2 px-3 text-right">Potential Fees</th>
                  <th className="py-2 px-3 text-right">Recorded Fee Reversals</th>
                  <th className="py-2 px-3 text-right">Net Recognized</th>
                  <th className="py-2 pl-3 text-right">Fallback Dates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {chartData.items.map((pt) => (
                  <tr key={pt.monthKey} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-4 font-medium text-slate-800">{pt.label}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700">
                      {formatPaiseToINR(pt.earnedFeePaise, { alwaysShowDecimals: true })}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-indigo-700">
                      {formatPaiseToINR(pt.potentialFeePaise, { alwaysShowDecimals: true })}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-600">
                      {formatPaiseToINR(pt.recordedFeeReversalPaise, {
                        alwaysShowDecimals: true,
                      })}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatPaiseToINR(pt.netRecognizedFeePaise, {
                        alwaysShowDecimals: true,
                      })}
                    </td>
                    <td className="py-2 pl-3 text-right text-slate-500">
                      {pt.fallbackDatesCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
