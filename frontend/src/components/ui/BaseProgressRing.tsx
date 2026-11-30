import type { ReactNode } from 'react';

type BaseProgressRingProps = {
  // 0 to 100.
  percent: number;
  // Read aloud instead of the picture, with the percentage in it.
  label: string;
  children?: ReactNode;
};

const SIZE = 116;
const STROKE = 12;
const CENTER = SIZE / 2;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const FULL = 100;

// The design-system calorie ring (Progress.md): a 116 px ring with a 12 px
// stroke that starts at 12 o'clock; the centre holds the numbers.
export default function BaseProgressRing({ percent, label, children }: BaseProgressRingProps) {
  return (
    <div className="fc-ring" role="img" aria-label={label}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle
          className="fc-ring__track"
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
        />
        {percent > 0 && (
          <circle
            className="fc-ring__value"
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - percent / FULL)}
            transform={`rotate(-90 ${CENTER} ${CENTER})`}
          />
        )}
      </svg>
      <div className="fc-ring__label">{children}</div>
    </div>
  );
}
