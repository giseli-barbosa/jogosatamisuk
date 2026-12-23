// apps/web/src/components/ui/CountdownRing.tsx
"use client";

export interface CountdownRingProps {
  secs: number;
  total: number;
  size?: number;
  strokeWidth?: number;
  urgentAt?: number;
  className?: string;
}

export function CountdownRing({
  secs,
  total,
  size = 40,
  strokeWidth = 4,
  urgentAt = 5,
  className,
}: CountdownRingProps) {
  const safeTotal = Math.max(1, total);
  const safeSecs = Math.max(0, secs);
  const fraction = Math.max(0, Math.min(1, safeSecs / safeTotal));
  const radius = Math.max(2, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - fraction);
  const urgent = safeSecs > 0 && safeSecs <= urgentAt;
  const stroke = urgent ? "var(--color-brass-500)" : "var(--color-glow)";
  const textFill = urgent ? "var(--color-brass-500)" : "var(--color-paper)";
  const extra = className ? " " + className : "";

  return (
    <svg
      width={size}
      height={size}
      viewBox={"0 0 " + size + " " + size}
      className={"shrink-0" + extra}
      role="img"
      aria-label={safeSecs + " segundos restantes"}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="var(--color-ivory-100)"
        strokeWidth={strokeWidth}
        opacity={0.3}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform={"rotate(-90 " + size / 2 + " " + size / 2 + ")"}
        style={{ transition: "stroke-dashoffset 0.25s linear, stroke 0.3s ease" }}
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        fontSize={size * 0.34}
        fontWeight={700}
        fill={textFill}
      >
        {safeSecs}
      </text>
    </svg>
  );
}

export default CountdownRing;