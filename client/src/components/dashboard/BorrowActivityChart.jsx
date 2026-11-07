import { useState, useId } from "react";
import { BarChart3, Calendar } from "lucide-react";

/**
 * Formats ISO date string "YYYY-MM-DD" to human readable short date "D MMM"
 */
const formatShortDate = (dateStr) => {
  if (!dateStr) return "";
  try {
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
    }).format(date);
  } catch {
    return dateStr;
  }
};

/**
 * Accessible SVG/CSS Bar Chart for Borrowing Activity Trends
 */
export default function BorrowActivityChart({
  trends = [],
  period = "30d",
  onPeriodChange,
  isLoading = false,
  totalBorrowedInPeriod = 0,
}) {
  const [hoveredBar, setHoveredBar] = useState(null);
  const chartId = useId();

  const maxCount = Math.max(
    4,
    ...trends.map((t) => Number(t.borrowCount) || 0)
  );

  // Y-axis grid increments
  const yTicks = [maxCount, Math.round(maxCount / 2), 0];

  return (
    <article
      className="flex flex-col rounded-2xl border border-[#F3E8C8] bg-white p-5 sm:p-6 shadow-sm"
      aria-labelledby={`${chartId}-heading`}
    >
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-gray-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <BarChart3 size={18} />
            </span>
            <h2
              id={`${chartId}-heading`}
              className="text-base font-bold text-[#1F2937]"
            >
              Borrowing Activity Trends
            </h2>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {totalBorrowedInPeriod} {totalBorrowedInPeriod === 1 ? "book" : "books"} borrowed in the selected period
          </p>
        </div>

        {/* Period Selector Tabs */}
        <div
          role="radiogroup"
          aria-label="Activity period"
          className="inline-flex rounded-xl bg-amber-50/70 p-1 text-xs font-semibold"
        >
          {["7d", "30d", "90d"].map((p) => {
            const label = p === "7d" ? "7 Days" : p === "30d" ? "30 Days" : "90 Days";
            const isSelected = period === p;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={isLoading}
                onClick={() => onPeriodChange?.(p)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  isSelected
                    ? "bg-[#F4B400] text-[#1F2937] shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="mt-6 flex-1 min-h-[220px] relative">
        {isLoading ? (
          <div className="flex h-52 items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-amber-600 border-t-transparent" />
          </div>
        ) : trends.length === 0 ? (
          <div className="flex h-52 flex-col items-center justify-center text-center text-gray-400">
            <Calendar size={28} className="text-gray-300" />
            <p className="mt-2 text-xs">No borrowing activity recorded for this period.</p>
          </div>
        ) : (
          <div className="flex flex-col h-full">
            {/* Tooltip Overlay */}
            {hoveredBar && (
              <div
                className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 z-10 rounded-lg bg-[#1F2937] px-2.5 py-1 text-[11px] font-medium text-white shadow-md transition-opacity"
              >
                <span>{formatShortDate(hoveredBar.date)}</span>:{" "}
                <strong className="text-amber-400">{hoveredBar.borrowCount}</strong> borrowings
              </div>
            )}

            {/* Bars and Grid */}
            <div className="relative flex-1 flex items-end gap-1.5 sm:gap-2.5 pt-6 pb-2 px-2 border-b border-gray-200">
              {/* Background Grid Lines */}
              <div className="absolute inset-0 flex flex-col justify-between pointer-events-none opacity-30">
                {yTicks.map((tick, idx) => (
                  <div key={idx} className="flex items-center w-full">
                    <span className="text-[10px] text-gray-400 w-6 text-right pr-2 select-none">
                      {tick}
                    </span>
                    <div className="flex-1 border-b border-gray-200" />
                  </div>
                ))}
              </div>

              {/* Data Bars */}
              <div className="flex-1 flex items-end justify-between h-full pl-6 pr-2 gap-1 sm:gap-2">
                {trends.map((item, idx) => {
                  const count = Number(item.borrowCount) || 0;
                  const heightPercent = Math.max(6, Math.round((count / maxCount) * 100));

                  return (
                    <div
                      key={item.date || idx}
                      className="group relative flex-1 flex flex-col items-center justify-end h-full"
                      onMouseEnter={() => setHoveredBar(item)}
                      onMouseLeave={() => setHoveredBar(null)}
                    >
                      <div
                        style={{ height: `${heightPercent}%` }}
                        className="w-full max-w-[28px] rounded-t-md bg-gradient-to-t from-[#F59E0B] to-[#F4B400] transition-all group-hover:from-amber-600 group-hover:to-[#FFCC33] shadow-xs cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* X-Axis Date Labels */}
            <div className="flex justify-between pl-8 pr-2 pt-2 text-[10px] text-gray-400 select-none">
              <span>{formatShortDate(trends[0]?.date)}</span>
              {trends.length > 2 && (
                <span>
                  {formatShortDate(trends[Math.floor(trends.length / 2)]?.date)}
                </span>
              )}
              <span>{formatShortDate(trends[trends.length - 1]?.date)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Semantic Table Fallback for Screen Readers (Modern Web Guidance) */}
      <table className="sr-only">
        <caption>Borrowing activity history for period: {period}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Borrowings</th>
          </tr>
        </thead>
        <tbody>
          {trends.map((t, idx) => (
            <tr key={idx}>
              <td>{t.date}</td>
              <td>{t.borrowCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

