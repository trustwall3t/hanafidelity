"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface TradingViewWidgetProps {
  assetSymbol: string;
  symbol: string;
  interval: string;
  currency?: string;
}

interface ChartPoint {
  time: number;
  price: number;
}

interface ChartPayload {
  points: ChartPoint[];
  currency?: string;
}

function formatPrice(price: number, currency?: string) {
  if (!currency) return price.toLocaleString(undefined, { maximumFractionDigits: 6 });
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 6,
  }).format(price);
}

function formatTime(time: number, interval: string) {
  const date = new Date(time);
  return interval === "D"
    ? date.toLocaleDateString()
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function ChartTooltip({
  active,
  payload,
  label,
  currency,
  interval,
}: {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: number;
  currency?: string;
  interval: string;
}) {
  const price = payload?.[0]?.value;
  if (!active || price == null || label == null) return null;

  return (
    <div className="rounded-md border border-border bg-background px-3 py-2 shadow-lg">
      <p className="text-xs text-muted-foreground">{formatTime(label, interval)}</p>
      <p className="mt-1 text-sm font-semibold text-foreground">
        {formatPrice(price, currency)}
      </p>
    </div>
  );
}

export default function TradingViewWidget({
  assetSymbol,
  symbol,
  interval,
  currency,
}: TradingViewWidgetProps) {
  const [points, setPoints] = useState<ChartPoint[]>([]);
  const [chartCurrency, setChartCurrency] = useState(currency);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const trendIsUp =
    points.length > 1 && points[points.length - 1].price >= points[0].price;
  const gradientId = useMemo(
    () => `price-area-${assetSymbol.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [assetSymbol],
  );

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadChart() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ symbol: assetSymbol, interval });
        const response = await fetch(`/api/market/chart?${params}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const payload = (await response.json()) as ChartPayload & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error ?? "Unable to load chart data.");
        }
        if (cancelled) return;
        setPoints(payload.points);
        setChartCurrency(payload.currency ?? currency);
      } catch (cause) {
        if (cancelled || controller.signal.aborted) return;
        setPoints([]);
        setError(
          cause instanceof Error ? cause.message : "Unable to load chart data.",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadChart();
    const refresh = setInterval(loadChart, 30_000);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(refresh);
    };
  }, [assetSymbol, currency, interval]);

  return (
    <div className="relative h-[380px] w-full overflow-hidden rounded-lg border border-border bg-card lg:h-[420px]">
      <div className="absolute left-4 top-3 z-10">
        <p className="text-sm font-semibold text-foreground">{symbol}</p>
        <p className="text-xs text-muted-foreground">
          {loading ? "Loading chart…" : `${points.length} price points`}
        </p>
      </div>
      {points.length > 0 ? (
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={points}
            margin={{ top: 52, right: 16, bottom: 4, left: 8 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={trendIsUp ? "#10b981" : "#ef4444"}
                  stopOpacity={0.28}
                />
                <stop
                  offset="95%"
                  stopColor={trendIsUp ? "#10b981" : "#ef4444"}
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(148, 163, 184, 0.14)" vertical={false} />
            <XAxis
              dataKey="time"
              tickFormatter={(value: number) => formatTime(value, interval)}
              minTickGap={32}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "currentColor", fontSize: 11 }}
            />
            <YAxis
              domain={["auto", "auto"]}
              orientation="right"
              tickFormatter={(value: number) =>
                new Intl.NumberFormat(undefined, {
                  notation: "compact",
                  maximumFractionDigits: 2,
                }).format(value)
              }
              axisLine={false}
              tickLine={false}
              tick={{ fill: "currentColor", fontSize: 11 }}
              width={56}
            />
            <Tooltip
              content={
                <ChartTooltip currency={chartCurrency} interval={interval} />
              }
            />
            <Area
              type="monotone"
              dataKey="price"
              stroke={trendIsUp ? "#10b981" : "#ef4444"}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-full items-center justify-center px-6 pt-10 text-center">
          <p className="text-sm text-muted-foreground">
            {error ?? (loading ? "Loading chart data…" : "No chart data available.")}
          </p>
        </div>
      )}
    </div>
  );
}
