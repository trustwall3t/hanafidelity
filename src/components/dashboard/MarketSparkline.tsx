"use client";

import { cn } from "@/lib/utils";

type MarketSparklineProps = {
  data: number[];
  positive: boolean;
  className?: string;
  gradientId: string;
};

export function MarketSparkline({
  data,
  positive,
  className,
  gradientId,
}: MarketSparklineProps) {
  if (data.length < 2) {
    return (
      <div
        className={cn(
          "h-11 w-full min-w-[88px] max-w-[140px] rounded-md bg-muted/50",
          className,
        )}
        aria-hidden
      />
    );
  }

  const stroke = positive ? "var(--brand)" : "hsl(0 72% 51%)";
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const points = data
    .map((value, index) => {
      const x = (index / (data.length - 1)) * 100;
      const y = 36 - ((value - min) / range) * 32;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div
      className={cn(
        "h-11 w-full min-w-[88px] max-w-[140px]",
        className,
      )}
      aria-hidden
    >
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="h-full w-full"
        role="img"
        aria-label={`${gradientId} recent price trend`}
      >
        <polyline
          points={points}
          fill="none"
          stroke={stroke}
          strokeWidth="1.75"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
