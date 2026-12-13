import { NextResponse } from "next/server";
import { COPY_TRADING } from "@/config/copy-trading";
import { db } from "@/lib/db";
import type { MarketAsset } from "@/lib/market";
import {
  isChinaMarketBoard,
  isInAsiaBoard,
  type AsiaBoardFilter,
} from "@/lib/market/china-board";
import {
  fetchCryptosMarkets,
  fetchStockQuote,
  fetchStocksBySymbols,
} from "@/lib/market/fetch-quotes";

const STOCKS = COPY_TRADING.assets
  .filter((asset) => asset.market === "STOCK")
  .map(({ symbol, name }) => ({ symbol, name }));

const ASIAN_SHARES = COPY_TRADING.assets
  .filter((asset) => asset.market === "ASIA")
  .map(({ symbol, name }) => ({ symbol, name }));

const EQUITY_SYMBOLS = new Set<string>(
  COPY_TRADING.assets
    .filter((asset) => asset.market !== "CRYPTO")
    .map((asset) => asset.symbol),
);
const ASSET_BY_SYMBOL = new Map<string, (typeof COPY_TRADING.assets)[number]>(
  COPY_TRADING.assets.map((asset) => [asset.symbol, asset]),
);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedType = searchParams.get("type");
  const requestedSymbol = searchParams.get("symbol")?.trim().toUpperCase();
  const type =
    requestedType === "stocks"
      ? "stocks"
      : requestedType === "asia" || requestedType === "A-shares"
        ? "asia"
        : "crypto";
  const requestedBoard = searchParams.get("board") ?? "all";
  if (
    type === "asia" &&
    requestedBoard !== "all" &&
    !isChinaMarketBoard(requestedBoard)
  ) {
    return NextResponse.json({ error: "Unknown Asian market board." }, { status: 400 });
  }
  const asiaBoard = requestedBoard as AsiaBoardFilter;
  const listedAsiaShares =
    type === "asia"
      ? ASIAN_SHARES.filter((asset) => isInAsiaBoard(asset.symbol, asiaBoard))
      : ASIAN_SHARES;
  const maxAssets =
    type === "asia" ? listedAsiaShares.length : type === "stocks" ? 20 : 20;
  const requestedLimitParam = searchParams.get("limit");
  const requestedLimit =
    requestedLimitParam == null ? 100 : Number(requestedLimitParam);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(maxAssets, Math.max(1, Math.floor(requestedLimit)))
    : maxAssets;
  const requestedOffset = Number(searchParams.get("offset"));
  const offset = Number.isFinite(requestedOffset)
    ? Math.min(maxAssets - 1, Math.max(0, Math.floor(requestedOffset)))
    : 0;

  try {
    if (requestedSymbol) {
      const asset =
        ASSET_BY_SYMBOL.get(requestedSymbol) ??
        (await db.copyAsset.findUnique({ where: { symbol: requestedSymbol } }));
      const assetType =
        asset?.market === "CRYPTO"
          ? "crypto"
          : asset?.market === "ASIA"
            ? "asia"
            : "stocks";
      if (!asset || assetType !== type) {
        return NextResponse.json(
          { error: "Unknown market asset." },
          { status: 404 },
        );
      }

      const quote =
        asset.market === "CRYPTO"
          ? (await fetchCryptosMarkets([asset.externalId], 1, false))[0]
          : await fetchStockQuote(asset.externalId, asset.name);
      return NextResponse.json(
        {
          type,
          updatedAt: new Date().toISOString(),
          assets: quote ? [quote] : [],
        },
        {
          headers: {
            "Cache-Control": "private, max-age=15, stale-while-revalidate=45",
          },
        },
      );
    }

    const assets: MarketAsset[] =
      type === "stocks"
        ? await fetchStocksBySymbols(STOCKS.slice(offset, offset + limit))
        : type === "asia"
          ? await fetchStocksBySymbols(ASIAN_SHARES.slice(offset, offset + limit))
          : (await fetchCryptosMarkets(undefined, limit))
              .filter((asset) => !EQUITY_SYMBOLS.has(asset.symbol))
              .slice(offset, offset + limit);

    return NextResponse.json(
      {
        type,
        updatedAt: new Date().toISOString(),
        assets,
        totalCount:
          type === "asia"
            ? listedAsiaShares.length
            : type === "stocks"
              ? STOCKS.length
              : assets.length,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=15, stale-while-revalidate=45",
        },
      },
    );
  } catch (error) {
    console.error("Market quotes error:", error);
    return NextResponse.json(
      { error: "Failed to load market data" },
      { status: 502 },
    );
  }
}
