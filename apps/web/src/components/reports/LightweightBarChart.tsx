export interface BarChartDatum {
  label: string;
  value: number;
  hint?: string;
}

export interface LightweightBarChartProps {
  title: string;
  data: BarChartDatum[];
  formatValue?: (value: number) => string;
}

export function LightweightBarChart({
  title,
  data,
  formatValue = (v) => v.toLocaleString('vi-VN'),
}: LightweightBarChartProps) {
  if (data.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Chưa có dữ liệu trong khoảng thời gian đã chọn.
      </p>
    );
  }

  const max = Math.max(...data.map((d) => d.value), 1);
  const barWidth = 36;
  const gap = 12;
  const chartHeight = 140;
  const labelHeight = 24;
  const svgWidth = Math.max(data.length * (barWidth + gap) + gap, 240);

  return (
    <div className="overflow-x-auto">
      <svg
        role="img"
        aria-label={title}
        viewBox={`0 0 ${svgWidth} ${chartHeight + labelHeight + 16}`}
        className="h-48 w-full min-w-[280px]"
      >
        {data.map((item, idx) => {
          const x = gap + idx * (barWidth + gap);
          const barH = Math.max(2, Math.round((item.value / max) * chartHeight));
          const y = chartHeight - barH + 8;
          return (
            <g key={`${item.label}-${idx}`}>
              <title>{`${item.label}: ${formatValue(item.value)}${item.hint ? ` (${item.hint})` : ''}`}</title>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={4}
                className="fill-primary/85"
              />
              <text
                x={x + barWidth / 2}
                y={chartHeight + labelHeight}
                textAnchor="middle"
                className="fill-muted-foreground text-[10px]"
              >
                {item.label.length > 8 ? `${item.label.slice(0, 7)}…` : item.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
