import { useMemo } from 'react';
import { generateQrMatrix } from '../features/operations/vietqr';

export interface QrCodeSvgProps {
  value: string;
  size?: number;
  label: string;
}

export function QrCodeSvg({ value, size = 164, label }: QrCodeSvgProps) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const quietZone = 2;
  const count = matrix.length;
  const viewBoxSize = count + quietZone * 2;

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      className="rounded border border-border bg-white"
    >
      <rect x="0" y="0" width={viewBoxSize} height={viewBoxSize} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((cell, c) =>
          cell ? (
            <rect
              key={`${r}-${c}`}
              x={c + quietZone}
              y={r + quietZone}
              width="1"
              height="1"
              fill="#0C0A09"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}
