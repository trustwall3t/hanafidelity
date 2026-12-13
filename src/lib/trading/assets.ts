import { COPY_TRADING } from "@/config/copy-trading";
import { db } from "@/lib/db";
import { fetchCryptosMarkets } from "@/lib/market/fetch-quotes";
import { defaultIconUrl } from "@/lib/trading/asset-logos";
import { assetCurrency } from "@/lib/trading/asset-currency";
import { fetchQuotesForCopyAssets } from "@/lib/trading/quotes";
import type { Asset, AssetCategory } from "@/types/trading";

export function marketToCategory(market: string): AssetCategory {
  const normalized = market.toUpperCase();
  if (normalized === "CRYPTO") return "crypto";
  if (normalized === "ASIA") return "asia";
  return "stocks";
}

export function tradingViewSymbol(symbol: string, market: string): string {
  const normalized = market.toUpperCase();
  if (normalized === "CRYPTO") {
    return `BINANCE:${symbol}USDT`;
  }
  if (normalized === "ASIA") {
    const [ticker, suffix] = symbol.split(".");
    const exchange: Record<string, string> = {
      HK: "HKEX",
      T: "TSE",
      NS: "NSE",
      KL: "KLSE",
      KS: "KRX",
      SI: "SGX",
      TW: "TWSE",
      SS: "SSE",
      SZ: "SZSE",
      AX: "ASX",
    };
    return suffix && exchange[suffix] ? `${exchange[suffix]}:${ticker}` : symbol;
  }
  return `NASDAQ:${symbol}`;
}

export async function ensureCopyAssets(): Promise<string[]> {
  const existing = await db.copyAsset.findMany({
    select: { symbol: true, market: true },
  });
  const existingSymbols = new Set(existing.map((asset) => asset.symbol));
  const data: Array<{
    symbol: string;
    name: string;
    market: string;
    externalId: string;
  }> = [];
  let cryptoAssets: Array<{
    symbol: string;
    name: string;
    market: string;
    externalId: string;
  }> = COPY_TRADING.assets.filter((asset) => asset.market === "CRYPTO");

  try {
    const marketAssets = await fetchCryptosMarkets(undefined, 250, false);
    const equitySymbols = new Set<string>(
      COPY_TRADING.assets
        .filter((asset) => asset.market !== "CRYPTO")
        .map((asset) => asset.symbol),
    );
    cryptoAssets = marketAssets
      .filter(
        (asset) =>
          asset.symbol && !equitySymbols.has(asset.symbol.toUpperCase()),
      )
      .slice(0, 20)
      .map((asset) => ({
        symbol: asset.symbol.toUpperCase(),
        name: asset.name,
        market: "CRYPTO" as const,
        externalId: asset.id,
      }));
  } catch (error) {
    console.error("Could not load top crypto assets:", error);
  }

  const configuredAssets = [
    ...COPY_TRADING.assets.filter((asset) => asset.market !== "CRYPTO"),
    ...cryptoAssets,
  ];
  const knownSymbols = new Set(existingSymbols);
  for (const asset of configuredAssets) {
    if (knownSymbols.has(asset.symbol)) continue;
    knownSymbols.add(asset.symbol);
    data.push(asset);
  }

  if (data.length > 0) {
    await db.copyAsset.createMany({
      data: data.map((asset) => ({ ...asset })),
      skipDuplicates: true,
    });
  }

  return cryptoAssets.map((asset) => asset.symbol);
}

function rowToAsset(
  row: {
    symbol: string;
    name: string;
    market: string;
    externalId: string;
  },
  quote?: {
    price: number;
    changePercent: number;
    iconUrl?: string;
    changeAbsolute?: number;
    previousClose?: number;
    dayHigh?: number;
    dayLow?: number;
    volume?: number;
    marketCap?: number;
    circulatingSupply?: number;
    marketRank?: number;
    exchange?: string;
    marketState?: string;
    quoteAsOf?: number;
  },
): Asset {
  const category = marketToCategory(row.market);
  return {
    symbol: row.symbol,
    name: row.name,
    market: row.market,
    category,
    iconUrl: quote?.iconUrl ?? defaultIconUrl(row.symbol, row.market),
    tradingViewSymbol: tradingViewSymbol(row.symbol, row.market),
    currency: assetCurrency(row.externalId),
    changeAbsolute: quote?.changeAbsolute,
    previousClose: quote?.previousClose,
    dayHigh: quote?.dayHigh,
    dayLow: quote?.dayLow,
    volume: quote?.volume,
    marketCap: quote?.marketCap,
    circulatingSupply: quote?.circulatingSupply,
    marketRank: quote?.marketRank,
    exchange: quote?.exchange,
    marketState: quote?.marketState,
    quoteAsOf: quote?.quoteAsOf,
    price: quote?.price ?? 0,
    changePercent: quote?.changePercent ?? 0,
  };
}

export async function loadTradingAssetsWithPrices(): Promise<Asset[]> {
  const cryptoSymbols = await ensureCopyAssets();
  const symbols = [
    ...COPY_TRADING.assets
      .filter((asset) => asset.market !== "CRYPTO")
      .map((asset) => asset.symbol),
    ...cryptoSymbols,
  ];
  const rows = await db.copyAsset.findMany({
    where: { symbol: { in: symbols } },
    orderBy: { symbol: "asc" },
  });

  return rows.map((row) => rowToAsset(row));
}

export async function refreshAssetPrices(): Promise<
  Array<{
    symbol: string;
    price: number;
    changePercent: number;
    iconUrl?: string;
  }>
> {
  const rows = await db.copyAsset.findMany({ orderBy: { symbol: "asc" } });
  const quoteMap = await fetchQuotesForCopyAssets(rows);

  return rows.map((row) => {
    const q = quoteMap.get(row.symbol);
    return {
      symbol: row.symbol,
      price: q?.price ?? 0,
      changePercent: q?.changePercent ?? 0,
      iconUrl: q?.iconUrl,
    };
  });
}
