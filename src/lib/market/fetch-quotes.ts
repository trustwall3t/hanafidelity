import type { MarketAsset } from "@/lib/market";
import { downsampleSparkline, resolveSparkline } from "@/lib/market/sparkline-utils";

const STOCK_QUOTE_CACHE_TTL_MS = 60_000;
const stockQuoteCache = new Map<
  string,
  { expiresAt: number; value: MarketAsset }
>();
const stockQuoteInFlight = new Map<string, Promise<MarketAsset>>();

export async function fetchCryptosMarkets(
  externalIds?: string[],
  limit = 100,
  includeSparkline = true,
): Promise<MarketAsset[]> {
  const ids = externalIds?.filter(Boolean);
  const pageSize = Math.min(250, Math.max(1, Math.floor(limit)));
  const url =
    ids && ids.length > 0
      ? `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids.join(","))}&sparkline=${includeSparkline}&price_change_percentage=24h&per_page=250`
      : `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${pageSize}&page=1&sparkline=${includeSparkline}&price_change_percentage=24h`;

  const res = await fetch(url, {
    next: { revalidate: 30 },
    headers: { Accept: "application/json" },
  });

  if (!res.ok) {
    throw new Error(`Crypto fetch failed: ${res.status}`);
  }

  const data = (await res.json()) as Array<{
    id: string;
    symbol: string;
    name: string;
    current_price: number;
    price_change_24h: number | null;
    price_change_percentage_24h: number | null;
    high_24h: number | null;
    low_24h: number | null;
    total_volume: number | null;
    market_cap: number | null;
    circulating_supply: number | null;
    market_cap_rank: number | null;
    image: string;
    sparkline_in_7d?: { price?: number[] };
  }>;

  const assets = data.map((coin) => {
    const price = coin.current_price ?? 0;
    const changePercent = coin.price_change_percentage_24h ?? 0;
    const rawSpark = coin.sparkline_in_7d?.price;
    return {
      id: coin.id,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      price,
      changePercent,
      changeAbsolute: coin.price_change_24h ?? 0,
      currency: "USD",
      previousClose:
        coin.current_price != null && coin.price_change_24h != null
          ? coin.current_price - coin.price_change_24h
          : undefined,
      dayHigh: coin.high_24h ?? undefined,
      dayLow: coin.low_24h ?? undefined,
      volume: coin.total_volume ?? undefined,
      marketCap: coin.market_cap ?? undefined,
      circulatingSupply: coin.circulating_supply ?? undefined,
      marketRank: coin.market_cap_rank ?? undefined,
      exchange: "Crypto market",
      marketState: "Live",
      image: coin.image,
      sparkline: resolveSparkline(rawSpark, price, changePercent),
    };
  });
  if (ids) return assets;

  const symbols = new Set<string>();
  return assets.filter((asset) => {
    const symbol = asset.symbol.toUpperCase();
    if (!symbol || symbols.has(symbol)) return false;
    symbols.add(symbol);
    return true;
  });
}

async function fetchStockQuoteUncached(
  symbol: string,
  fallbackName: string,
): Promise<MarketAsset> {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=30m&range=5d`,
    {
      next: { revalidate: 30 },
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0",
      },
    },
  );

  if (!res.ok) {
    throw new Error(`Stock fetch failed for ${symbol}: ${res.status}`);
  }

  const data = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: {
          shortName?: string;
          longName?: string;
          currency?: string;
          regularMarketPrice?: number;
          regularMarketChangePercent?: number;
          fulldayChange?: number;
          chartPreviousClose?: number;
          regularMarketDayHigh?: number;
          regularMarketDayLow?: number;
          regularMarketVolume?: number;
          marketCap?: number;
          exchangeName?: string;
          marketState?: string;
          regularMarketTime?: number;
        };
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
        };
      }>;
    };
  };

  const result = data.chart?.result?.[0];
  const meta = result?.meta;
  const closes =
    result?.indicators?.quote?.[0]?.close?.filter(
      (c): c is number => c != null && Number.isFinite(c) && c > 0,
    ) ?? [];
  const price = meta?.regularMarketPrice ?? 0;
  const changePercent = meta?.regularMarketChangePercent ?? 0;
  const previousClose = meta?.chartPreviousClose ?? 0;
  const changeAbsolute =
    meta?.fulldayChange ?? (previousClose ? price - previousClose : 0);

  return {
    id: symbol,
    symbol,
    name: meta?.shortName || meta?.longName || fallbackName,
    price,
    changePercent,
    changeAbsolute,
    currency: meta?.currency,
    previousClose: previousClose || undefined,
    dayHigh: meta?.regularMarketDayHigh,
    dayLow: meta?.regularMarketDayLow,
    volume: meta?.regularMarketVolume,
    marketCap: meta?.marketCap,
    exchange: meta?.exchangeName,
    marketState: meta?.marketState,
    quoteAsOf: meta?.regularMarketTime,
    image: `https://financialmodelingprep.com/image-stock/${encodeURIComponent(symbol)}.png`,
    sparkline: resolveSparkline(
      closes.length ? downsampleSparkline(closes) : undefined,
      price,
      changePercent,
    ),
  };
}

export async function fetchStockQuote(
  symbol: string,
  fallbackName: string,
): Promise<MarketAsset> {
  const cached = stockQuoteCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const inFlight = stockQuoteInFlight.get(symbol);
  if (inFlight) return inFlight;

  const request = fetchStockQuoteUncached(symbol, fallbackName)
    .then((quote) => {
      stockQuoteCache.set(symbol, {
        expiresAt: Date.now() + STOCK_QUOTE_CACHE_TTL_MS,
        value: quote,
      });
      return quote;
    })
    .finally(() => {
      stockQuoteInFlight.delete(symbol);
    });

  stockQuoteInFlight.set(symbol, request);
  return request;
}

export async function fetchCryptoFromBinance(
  symbol: string,
): Promise<Pick<MarketAsset, "price" | "changePercent"> | null> {
  const pair = `${symbol.toUpperCase()}USDT`;
  try {
    const res = await fetch(
      `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(pair)}`,
      { next: { revalidate: 15 }, headers: { Accept: "application/json" } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      lastPrice?: string;
      priceChangePercent?: string;
    };
    const price = Number(data.lastPrice);
    if (!Number.isFinite(price) || price <= 0) return null;
    return {
      price,
      changePercent: Number(data.priceChangePercent ?? 0),
    };
  } catch {
    return null;
  }
}

export async function fetchStocksBySymbols(
  symbols: Array<{ symbol: string; name: string }>,
): Promise<MarketAsset[]> {
  const results: Array<MarketAsset | undefined> = new Array(symbols.length);
  let nextIndex = 0;
  const concurrency = Math.min(12, symbols.length);

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (nextIndex < symbols.length) {
        const index = nextIndex++;
        const asset = symbols[index];
        try {
          results[index] = await fetchStockQuote(asset.symbol, asset.name);
        } catch {
          results[index] = undefined;
        }
      }
    }),
  );

  return results.filter((asset): asset is MarketAsset => asset != null);
}
