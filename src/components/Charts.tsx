import React, { useState } from 'react';

export interface BarDatum {
  label: string;
  value: number;
  secondary?: number;
}

export const SimpleBarChart: React.FC<{
  data: BarDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  unit?: string;
  emptyText?: string;
}> = ({
  data,
  primaryLabel = 'Value',
  secondaryLabel,
  primaryColor = '#92DE64',
  secondaryColor = '#4A8B82',
  unit = '',
  emptyText = 'No records available yet for this chart.',
}) => {
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-[220px] flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E4E8E5] bg-[#F4F6F4] px-4 text-center">
        <p className="text-xs font-medium text-[#6B7270]">{emptyText}</p>
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => Math.max(d.value, d.secondary ?? 0)));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-[#6B7270]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: primaryColor }} />
          <span>{primaryLabel}</span>
        </span>
        {secondaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: secondaryColor }} />
            <span>{secondaryLabel}</span>
          </span>
        )}
      </div>

      <div className="space-y-2.5">
        {data.map((row) => {
          const pct1 = Math.min(100, Math.round((row.value / maxVal) * 100));
          const pct2 =
            row.secondary !== undefined
              ? Math.min(100, Math.round((row.secondary / maxVal) * 100))
              : 0;
          const isHovered = hoveredLabel === row.label;
          return (
            <div
              key={row.label}
              onMouseEnter={() => setHoveredLabel(row.label)}
              onMouseLeave={() => setHoveredLabel(null)}
              className={`rounded-lg px-2 py-1 transition-colors ${
                isHovered ? 'bg-[#F4F6F4]' : ''
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-[#111815] truncate max-w-[60%]">{row.label}</span>
                <span className="tabular-nums font-mono text-[11px] text-[#6B7270]">
                  {row.value}
                  {unit}
                  {row.secondary !== undefined ? ` / ${row.secondary}${unit}` : ''}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#ECEFED] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct1}%`, backgroundColor: primaryColor }}
                />
              </div>
              {row.secondary !== undefined && row.secondary > 0 && (
                <div className="mt-1 h-1.5 w-full rounded-full bg-[#ECEFED] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct2}%`, backgroundColor: secondaryColor }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface DonutDatum {
  label: string;
  value: number;
  color: string;
}

export const DonutChart: React.FC<{
  data: DonutDatum[];
  centerLabel: string;
  emptyText?: string;
}> = ({ data, centerLabel, emptyText = 'Add food items to view breakdown.' }) => {
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0);

  if (total === 0) {
    return (
      <div className="h-[220px] flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E4E8E5] bg-[#F4F6F4] px-4 text-center">
        <p className="text-xs font-medium text-[#6B7270]">{emptyText}</p>
      </div>
    );
  }

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;
  const activeDatum = data.find((d) => d.label === hoveredSlice);

  return (
    <div className="@container">
      <div className="flex flex-col @[390px]:flex-row items-center gap-4 @[390px]:gap-7">
        <div className="relative h-36 w-36 @[390px]:h-40 @[390px]:w-40 shrink-0">
          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
            <circle cx="70" cy="70" r={radius} fill="none" stroke="#ECEFED" strokeWidth="17" />
            {data.map((slice) => {
              const frac = slice.value / total;
              const dash = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              const isHovered = hoveredSlice === slice.label;
              return (
                <circle
                  key={slice.label}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={isHovered ? '20' : '17'}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={offset}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredSlice(slice.label)}
                  onMouseLeave={() => setHoveredSlice(null)}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
            <span className="text-xl font-bold text-[#111815] tabular-nums leading-tight">
              {activeDatum ? activeDatum.value : total}
            </span>
            <span className="text-[11px] text-[#6B7270] truncate max-w-[82px]">
              {activeDatum ? activeDatum.label : centerLabel}
            </span>
          </div>
        </div>

        <div className="w-full min-w-0 flex-1 space-y-1">
          {data.map((slice) => (
            <div
              key={slice.label}
              onMouseEnter={() => setHoveredSlice(slice.label)}
              onMouseLeave={() => setHoveredSlice(null)}
              className={`flex items-center justify-between gap-2 text-xs rounded-md px-2 py-1 transition-colors cursor-default ${
                hoveredSlice === slice.label ? 'bg-[#F4F6F4]' : ''
              }`}
            >
              <span className="inline-flex items-center gap-2 text-[#111815] min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate">{slice.label}</span>
              </span>
              <span className="tabular-nums font-mono text-[11px] text-[#6B7270] whitespace-nowrap shrink-0">
                {slice.value} ({Math.round((slice.value / total) * 100)}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
