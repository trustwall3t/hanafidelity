import { NextResponse } from "next/server";
import { db } from "@/lib/db";

const CHART_INTERVALS = {
  "5": { yahoo: "5m", yahooRange: "1d", cryptoDays: "1" },
  "15": { yahoo: "15m", yahooRange: "5d", cryptoDays: "7" },
  "60": { yahoo: "60m", yahooRange: "1mo", cryptoDays: "30" },
  D: { yahoo: "1d", yahooRange: "1y", cryptoDays: "365" },
} as const;

type ChartInterval = keyof typeof CHART_INTERVALS;

type PricePoint = {
  time: number;
  price: number;
};

function isChartInterval(value: string | null): value is ChartInterval {
  return value != null && value in CHART_INTERVALS;
}

async function fetchCryptoPoints(
  externalId: string,
  interval: ChartInterval,
): Promise<PricePoint[]> {
  const url = new URL(
    `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(externalId)}/market_chart`,
  );
  url.searchParams.set("vs_currency", "usd");
  url.searchParams.set("days", CHART_INTERVALS[interval].cryptoDays);

  const response = await fetch(url, {
    next: { revalidate: 30 },
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Crypto chart fetch failed: ${response.status}`);
  }

  const data = (await response.json()) as { prices?: Array<[number, number]> };
  const rows = data.prices ?? [];
  const step = Math.max(1, Math.ceil(rows.length / 120));
  const sampled = rows.filter((_, index) => index % step === 0);
  const last = rows.at(-1);
  if (last && sampled.at(-1) !== last) sampled.push(last);

  return sampled.flatMap(([time, price]) =>
    Number.isFinite(time) && Number.isFinite(price) && price > 0
      ? [{ time, price }]
      : [],
  );
}

async function fetchStockPoints(
  symbol: string,
  interval: ChartInterval,
): Promise<PricePoint[]> {
  const settings = CHART_INTERVALS[interval];
  const url = new URL(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`,
  );
  url.searchParams.set("interval", settings.yahoo);
  url.searchParams.set("range", settings.yahooRange);

  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0",
    },
  });
  if (!response.ok) {
    throw new Error(`Stock chart fetch failed: ${response.status}`);
  }

  const data = (await response.json()) as {
    chart?: {
      error?: { description?: string } | null;
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
        };
      }> | null;
    };
  };
  const result = data.chart?.result?.[0];
  if (!result) {
    throw new Error(data.chart?.error?.description ?? "Chart data unavailable");
  }

  const timestamps = result.timestamp ?? [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  return timestamps.flatMap((timestamp, index) => {
    const price = closes[index];
    return typeof price === "number" &&
      Number.isFinite(price) &&
      price > 0
      ? [{ time: timestamp * 1000, price }]
      : [];
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get("symbol")?.trim().toUpperCase();
  const interval = searchParams.get("interval");

  if (!symbol || !isChartInterval(interval)) {
    return NextResponse.json(
      { error: "A valid asset symbol and chart interval are required." },
      { status: 400 },
    );
  }

  try {
    const asset = await db.copyAsset.findUnique({ where: { symbol } });
    if (!asset) {
      return NextResponse.json({ error: "Unknown market asset." }, { status: 404 });
    }

    const points =
      asset.market.toUpperCase() === "CRYPTO"
        ? await fetchCryptoPoints(asset.externalId, interval)
        : await fetchStockPoints(asset.externalId, interval);

    if (points.length === 0) {
      return NextResponse.json(
        { error: "No chart data is currently available for this asset." },
        { status: 502 },
      );
    }

    return NextResponse.json({
      symbol: asset.symbol,
      currency: asset.market.toUpperCase() === "CRYPTO" ? "USD" : undefined,
      interval,
      points,
    });
  } catch (error) {
    console.error("Market chart error:", error);
    return NextResponse.json(
      { error: "Unable to load chart data right now." },
      { status: 502 },
    );
  }
}
