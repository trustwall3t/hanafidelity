"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { placeTrade } from "@/actions/user/placeTrade";
import { syncTrades } from "@/actions/user/syncTrade";
import AssetTicker from "./AssetTicker";
import TradePanel from "./TradePanel";
import TradesList from "./TradeList";
import {
  CHART_INTERVALS,
  type Asset,
  type AssetCategory,
  type ChartInterval,
  type Trade,
  type TradeDirection,
} from "@/types/trading";
import { mergeOpenTrades } from "@/lib/trading/merge-open-trades";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import type { MarketAsset } from "@/lib/market";

const TradingViewWidget = dynamic(() => import("./TradingviewWidget"), {
  ssr: false,
  loading: () => (
    <div className="h-[380px] animate-pulse rounded-lg border border-border bg-muted lg:h-[420px]" />
  ),
});

const CHART_INTERVAL_MAP: Record<ChartInterval, string> = {
  "5M": "5",
  "15M": "15",
  "1H": "60",
  "1D": "D",
};

const TRADE_POLL_INTERVAL_MS = 5000;
const TRADE_POLL_FAST_MS = 1500;
const TRADE_POLL_IDLE_MS = 15000;
const PRICE_POLL_INTERVAL_MS = 30_000;

function firstPricedAsset(list: Asset[]) {
  return list.find((a) => a.price > 0) ?? list[0];
}

function initialTradingState(assets: Asset[]) {
  const asia = assets.filter((a) => a.category === "asia");
  const crypto = assets.filter((a) => a.category === "crypto");
  const stocks = assets.filter((a) => a.category === "stocks");
  const asiaPriced = asia.filter((a) => a.price > 0).length;
  const cryptoPriced = crypto.filter((a) => a.price > 0).length;
  const stocksPriced = stocks.filter((a) => a.price > 0).length;
  let category: AssetCategory = "stocks";
  let highestCount = stocksPriced;
  if (cryptoPriced > highestCount) {
    category = "crypto";
    highestCount = cryptoPriced;
  }
  if (asiaPriced > highestCount) category = "asia";
  const pool =
    category === "stocks" ? stocks : category === "crypto" ? crypto : asia;
  const pick = firstPricedAsset(pool) ?? firstPricedAsset(assets);
  return { category, symbol: pick?.symbol ?? "" };
}

function formatInstrumentPrice(
  value: number | undefined,
  currency: string | undefined,
) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (!currency) return value.toLocaleString();
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 4,
  }).format(value);
}

function formatMarketNumber(value: number | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

const instrumentProfiles: Record<string, string> = {
  BTC: "Bitcoin is a decentralized digital currency that uses a public blockchain and a proof-of-work network.",
  ETH: "Ether is the native asset of Ethereum, a programmable blockchain used for smart contracts and decentralized applications.",
  SOL: "Solana is the native asset of a blockchain designed for high-throughput transactions and decentralized applications.",
  BNB: "BNB is the utility token associated with the BNB Chain ecosystem and is used across its network services.",
  XRP: "XRP is a digital asset used on the XRP Ledger, a public network designed to support fast value transfers.",
  ADA: "Cardano is a proof-of-stake blockchain platform, and ADA is its native digital asset.",
  DOGE: "Dogecoin is a peer-to-peer cryptocurrency that began as a community-focused digital currency.",
  AVAX: "Avalanche is a blockchain platform for decentralized applications, and AVAX is its native digital asset.",
  AAPL: "Apple designs and sells consumer devices, software, and digital services, including the iPhone and Mac.",
  MSFT: "Microsoft develops software, cloud services, devices, and business productivity products.",
  NVDA: "NVIDIA designs graphics processors and computing platforms used in gaming, data centers, and artificial intelligence.",
  GOOGL: "Alphabet is the parent company of Google, whose businesses include internet search, advertising, cloud, and digital platforms.",
  AMZN: "Amazon operates online retail and marketplace services, alongside its AWS cloud-computing business.",
  META: "Meta Platforms operates social and communication services including Facebook, Instagram, and WhatsApp.",
  TSLA: "Tesla designs and sells electric vehicles, battery storage products, and related energy systems.",
  JPM: "JPMorgan Chase is a financial services company providing consumer and commercial banking, markets, and investment services.",
  V: "Visa operates a global electronic payments network connecting consumers, merchants, financial institutions, and governments.",
  UNH: "UnitedHealth Group operates health-benefit services and Optum health-care and technology businesses.",
  AVGO: "Broadcom develops semiconductor products and infrastructure software for enterprise and technology markets.",
  ORCL: "Oracle provides database software, cloud infrastructure, and enterprise applications.",
  "0700.HK": "Tencent is a Chinese technology company with businesses in social platforms, digital content, games, and financial technology.",
  "0005.HK": "HSBC Holdings is an international banking and financial services group headquartered in the United Kingdom.",
  "9988.HK": "Alibaba Group operates e-commerce platforms and cloud-computing and digital services, with a major presence in China.",
  "7203.T": "Toyota Motor is a Japanese automaker that manufactures and sells vehicles and mobility-related products worldwide.",
  "8306.T": "Mitsubishi UFJ Financial Group is a Japanese financial group with banking, trust, and securities businesses.",
  "HDFCBANK.NS": "HDFC Bank is an Indian private-sector bank serving retail, business, and corporate customers.",
  "1155.KL": "Malayan Banking, or Maybank, is a Malaysian banking group serving retail and business customers across Southeast Asia.",
  "005930.KS": "Samsung Electronics is a South Korean technology company producing consumer electronics, displays, and semiconductor products.",
  "D05.SI": "DBS Group is a Singapore-based financial services group with consumer, corporate, and institutional banking businesses.",
  "0941.HK": "China Mobile is a telecommunications operator providing mobile and related communication services in China.",
  "3690.HK": "Meituan operates Chinese technology platforms focused on local services, food delivery, and related commerce.",
  "1299.HK": "AIA Group is a pan-Asian life and health insurance group serving individual and corporate customers.",
  "2318.HK": "Ping An Insurance is a Chinese financial services group with insurance, banking, and technology-enabled services.",
  "0939.HK": "China Construction Bank is a major Chinese commercial bank serving personal, corporate, and public-sector customers.",
  "1398.HK": "Industrial and Commercial Bank of China is a Chinese commercial bank with retail and corporate financial services.",
  "0883.HK": "CNOOC is a Chinese energy company focused primarily on offshore oil and natural-gas exploration and production.",
  "0388.HK": "Hong Kong Exchanges and Clearing operates Hong Kong's securities and derivatives markets and related clearing services.",
  "0016.HK": "Sun Hung Kai Properties is a Hong Kong property developer and investor with commercial and residential real estate holdings.",
  "0001.HK": "CK Hutchison Holdings is a Hong Kong-based international group with businesses spanning ports, retail, infrastructure, and telecommunications.",
  "1810.HK": "Xiaomi is a Chinese consumer technology company known for smartphones, connected devices, and related services.",
};

function instrumentDescription(asset: Asset): string {
  if (asset.category === "crypto") {
    const profile = instrumentProfiles[asset.symbol];
    return [
      profile ??
        `${asset.name} is a digital asset traded on cryptocurrency markets.`,
      "Crypto markets operate around the clock, so prices can move at any time and may differ between trading venues.",
      "The quote and market statistics shown here come from the connected market-data feed and may be delayed.",
      "This is simulated price exposure only; it does not provide ownership or custody of the token.",
    ].join(" ");
  }

  const profile =
    instrumentProfiles[asset.symbol] ??
    `${asset.name} is a publicly listed company whose shares trade under the symbol ${asset.symbol}.`;
  const exchange = asset.exchange
    ? ` It is listed on ${asset.exchange}${asset.currency ? ` and quoted in ${asset.currency}` : ""}.`
    : asset.currency
      ? ` Its share price is quoted in ${asset.currency}.`
      : "";

  return `${profile}${exchange} Its share price can also respond to company updates, sector developments, and broader market conditions. This simulated position follows the quoted price only and does not provide share ownership, voting rights, or dividends.`;
}

function InstrumentDetails({ asset }: { asset: Asset }) {
  const isPositive = (asset.changeAbsolute ?? 0) >= 0;
  const range =
    asset.dayLow != null || asset.dayHigh != null
      ? `${formatInstrumentPrice(asset.dayLow, asset.currency)} – ${formatInstrumentPrice(asset.dayHigh, asset.currency)}`
      : "—";
  const details = [
    { label: "Exchange", value: asset.exchange ?? asset.market },
    { label: "Currency", value: asset.currency ?? "—" },
    {
      label: "Session",
      value: asset.marketState?.replaceAll("_", " ") ?? "—",
    },
    {
      label: "Previous close",
      value: formatInstrumentPrice(asset.previousClose, asset.currency),
    },
    { label: "Day range", value: range },
    { label: "24h volume", value: formatMarketNumber(asset.volume) },
    {
      label: asset.category === "crypto" ? "Market cap" : "Market value",
      value: formatMarketNumber(asset.marketCap),
    },
    ...(asset.category === "crypto"
      ? [
          {
            label: "Circulating supply",
            value: formatMarketNumber(asset.circulatingSupply),
          },
          {
            label: "Market rank",
            value: asset.marketRank ? `#${asset.marketRank}` : "—",
          },
        ]
      : []),
  ];

  return (
    <section
      aria-label={`${asset.name} market information`}
      className="space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Market information
          </h3>
          <p className="text-xs text-muted-foreground">
            {asset.name} · {asset.symbol}
          </p>
        </div>
        <div className="text-right">
          <p
            className={cn(
              "text-sm font-semibold tabular-nums",
              isPositive
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-red-600 dark:text-red-400",
            )}
          >
            {asset.changeAbsolute == null
              ? "—"
              : `${isPositive ? "+" : ""}${formatInstrumentPrice(asset.changeAbsolute, asset.currency)}`}
            {asset.price > 0 && ` (${asset.changePercent.toFixed(2)}%)`}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {asset.category === "crypto" ? "24-hour change" : "Session change"}
          </p>
        </div>
      </div>
      <p className="max-w-5xl text-sm leading-relaxed text-muted-foreground">
        {instrumentDescription(asset)}
      </p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {details.map((item) => (
          <div
            key={item.label}
            className="min-w-0 rounded-md bg-muted/35 px-3 py-2"
          >
            <dt className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {item.label}
            </dt>
            <dd className="mt-1 truncate text-sm font-medium tabular-nums text-foreground">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface TradingScreenProps {
  assets: Asset[];
  initialBalance: number;
  initialOpenTrades: Trade[];
  initialHistory: Trade[];
}

export default function TradingScreen({
  assets,
  initialBalance,
  initialOpenTrades,
  initialHistory,
}: TradingScreenProps) {
  const router = useRouter();
  const [category, setCategory] = useState<AssetCategory>(
    () => initialTradingState(assets).category,
  );
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => initialTradingState(assets).symbol,
  );
  const [chartInterval, setChartInterval] = useState<ChartInterval>("5M");
  const placingRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const priceRefreshInFlightRef = useRef(false);
  const notifiedTradeIdsRef = useRef(new Set<string>());

  const [balance, setBalance] = useState(initialBalance);
  const [openTrades, setOpenTrades] = useState<Trade[]>(initialOpenTrades);
  const [history, setHistory] = useState<Trade[]>(initialHistory);
  const [liveAssets, setLiveAssets] = useState<Asset[]>(assets);
  const [lastPriceUpdate, setLastPriceUpdate] = useState<Date>(() => new Date());
  const [priceError, setPriceError] = useState<string | null>(null);

  const visibleAssets = useMemo(
    () => liveAssets.filter((a) => a.category === category),
    [liveAssets, category],
  );

  const selectedAsset = useMemo(() => {
    const match = liveAssets.find((a) => a.symbol === selectedSymbol);
    if (match) return match;
    return visibleAssets[0] ?? liveAssets[0];
  }, [liveAssets, selectedSymbol, visibleAssets]);

  useEffect(() => {
    const visible = liveAssets.filter((a) => a.category === category);
    const stillVisible = visible.some((a) => a.symbol === selectedSymbol);
    if (!stillVisible && visible[0]) {
      setSelectedSymbol(visible[0].symbol);
    }
  }, [category, liveAssets, selectedSymbol]);

  useEffect(() => {
    const current = liveAssets.find((a) => a.symbol === selectedSymbol);
    if (current && current.price > 0) return;
    const pool = liveAssets.filter((a) => a.category === category);
    const better = firstPricedAsset(pool) ?? firstPricedAsset(liveAssets);
    if (better?.symbol && better.symbol !== selectedSymbol) {
      setSelectedSymbol(better.symbol);
    }
  }, [liveAssets, category, selectedSymbol]);

  useEffect(() => {
    for (const trade of initialHistory) {
      notifiedTradeIdsRef.current.add(trade.id);
    }
  }, [initialHistory]);

  const openTradesRef = useRef(openTrades);
  openTradesRef.current = openTrades;

  const hasExpiredOpenTrades = useMemo(
    () =>
      openTrades.some(
        (t) =>
          t.status === "open" &&
          new Date(t.expiresAt).getTime() <= Date.now(),
      ),
    [openTrades],
  );

  const notifySettlements = (
    previous: Trade[],
    result: { openTrades: Trade[]; history: Trade[] },
  ) => {
    for (const trade of previous) {
      if (trade.id.startsWith("pending-")) continue;
      if (result.openTrades.some((o) => o.id === trade.id)) continue;

      const settled = result.history.find((h) => h.id === trade.id);
      if (!settled || notifiedTradeIdsRef.current.has(settled.id)) continue;

      notifiedTradeIdsRef.current.add(settled.id);

      if (settled.status === "won") {
        toast.success(
          `${settled.assetSymbol} won +$${settled.profit?.toFixed(2)}`,
        );
      } else if (settled.status === "lost") {
        toast.error(
          `${settled.assetSymbol} lost $${Math.abs(settled.profit ?? 0).toFixed(2)}`,
        );
      }
    }
  };

  const refreshTrades = async () => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;

    try {
      const previous = openTradesRef.current;
      const result = await syncTrades();
      if ("error" in result) return;

      notifySettlements(previous, result);
      setBalance(result.balance);
      setOpenTrades((prev) => mergeOpenTrades(prev, result.openTrades));
      setHistory(result.history);
    } finally {
      syncInFlightRef.current = false;
    }
  };

  const refreshPrices = useCallback(async () => {
    if (priceRefreshInFlightRef.current) return;
    priceRefreshInFlightRef.current = true;
    try {
      const response = await fetch(
        `/api/market/quotes?type=${category}&limit=20`,
        {
          cache: "no-store",
        },
      );
      if (!response.ok) throw new Error("Could not refresh market prices.");
      const result = (await response.json()) as {
        assets?: MarketAsset[];
      };
      const bySymbol = new Map(
        (result.assets ?? []).map((asset) => [asset.symbol.toUpperCase(), asset]),
      );
      if (selectedSymbol && !bySymbol.has(selectedSymbol.toUpperCase())) {
        try {
          const params = new URLSearchParams({
            type: category,
            symbol: selectedSymbol,
          });
          const selectedResponse = await fetch(
            `/api/market/quotes?${params}`,
            { cache: "no-store" },
          );
          if (!selectedResponse.ok) {
            throw new Error("Could not refresh the selected market price.");
          }
          const selectedResult = (await selectedResponse.json()) as {
            assets?: MarketAsset[];
          };
          for (const asset of selectedResult.assets ?? []) {
            bySymbol.set(asset.symbol.toUpperCase(), asset);
          }
        } catch (error) {
          console.error("Selected price refresh failed:", error);
        }
      }
      if (bySymbol.size === 0) {
        throw new Error("No quotes were returned for this market.");
      }

      setLiveAssets((prev) =>
        prev.map((asset) => {
          if (asset.category !== category) return asset;
          const update = bySymbol.get(asset.symbol.toUpperCase());
          if (!update) return asset;
          return {
            ...asset,
            price: update.price,
            changePercent: update.changePercent,
            currency: update.currency ?? asset.currency,
            iconUrl: update.image ?? asset.iconUrl,
            changeAbsolute: update.changeAbsolute ?? asset.changeAbsolute,
            previousClose: update.previousClose ?? asset.previousClose,
            dayHigh: update.dayHigh ?? asset.dayHigh,
            dayLow: update.dayLow ?? asset.dayLow,
            volume: update.volume ?? asset.volume,
            marketCap: update.marketCap ?? asset.marketCap,
            circulatingSupply:
              update.circulatingSupply ?? asset.circulatingSupply,
            marketRank: update.marketRank ?? asset.marketRank,
            exchange: update.exchange ?? asset.exchange,
            marketState: update.marketState ?? asset.marketState,
            quoteAsOf: update.quoteAsOf ?? asset.quoteAsOf,
          };
        }),
      );
      setLastPriceUpdate(new Date());
      setPriceError(null);
    } catch (err) {
      console.error("Price refresh failed:", err);
      setPriceError(
        err instanceof Error
          ? err.message
          : "Market prices are temporarily unavailable.",
      );
    } finally {
      priceRefreshInFlightRef.current = false;
    }
  }, [category, selectedSymbol]);

  useEffect(() => {
    void refreshPrices();
    const interval = setInterval(refreshPrices, PRICE_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [refreshPrices]);

  useEffect(() => {
    void refreshTrades();

    const pollMs = hasExpiredOpenTrades
      ? TRADE_POLL_FAST_MS
      : openTrades.length > 0
        ? TRADE_POLL_INTERVAL_MS
        : TRADE_POLL_IDLE_MS;

    const interval = setInterval(refreshTrades, pollMs);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasExpiredOpenTrades, openTrades.length]);

  const handlePlaceTrade = ({
    direction,
    stake,
    durationSeconds,
  }: {
    direction: TradeDirection;
    stake: number;
    durationSeconds: number;
  }) => {
    if (!selectedAsset || placingRef.current) return;
    if (selectedAsset.price <= 0) {
      toast.error("Price not loaded yet. Wait a moment and try again.");
      return;
    }

    const stakeAmount = Math.round(stake * 100) / 100;
    if (stakeAmount <= 0 || stakeAmount > balance) return;

    placingRef.current = true;

    const openedAt = new Date();
    const expiresAt = new Date(openedAt.getTime() + durationSeconds * 1000);
    const tempId = `pending-${openedAt.getTime()}`;

    const optimisticTrade: Trade = {
      id: tempId,
      assetSymbol: selectedAsset.symbol,
      assetName: selectedAsset.name,
      direction,
      stake: stakeAmount,
      durationSeconds,
      entryPrice: selectedAsset.price,
      exitPrice: null,
      profit: null,
      status: "open",
      openedAt: openedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      closedAt: null,
    };

    setBalance((prev) => prev - stakeAmount);
    setOpenTrades((prev) => [optimisticTrade, ...prev]);
    toast.success(
      `Trade placed: ${direction.toUpperCase()} ${selectedAsset.symbol}`,
    );

    const formData = new FormData();
    formData.append("assetSymbol", selectedAsset.symbol);
    formData.append("direction", direction);
    formData.append("stake", String(stakeAmount));
    formData.append("durationSeconds", String(durationSeconds));

    void placeTrade(formData)
      .then((result) => {
        if (result?.error) {
          setBalance((prev) => prev + stakeAmount);
          setOpenTrades((prev) => prev.filter((t) => t.id !== tempId));
          toast.error(result.error);
          return;
        }

        if (result.balance != null) {
          setBalance(result.balance);
        }

        if (result.trade) {
          setOpenTrades((prev) =>
            prev.map((t) => (t.id === tempId ? result.trade! : t)),
          );
        }
        void refreshTrades();
        router.refresh();
      })
      .catch(() => {
        setBalance((prev) => prev + stakeAmount);
        setOpenTrades((prev) => prev.filter((t) => t.id !== tempId));
        toast.error("Failed to place trade. Please try again.");
      })
      .finally(() => {
        placingRef.current = false;
      });
  };

  if (!selectedAsset) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground">
        No tradeable assets are available right now.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1">
          {(["stocks", "crypto", "asia"] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "rounded-md px-4 py-2 text-sm font-medium capitalize transition",
                category === cat
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {cat === "asia" ? "Asia" : cat}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          Prices refresh every 30 seconds · Updated{" "}
          {lastPriceUpdate.toLocaleTimeString()}
        </p>
      </div>

      <AssetTicker
        assets={visibleAssets}
        selectedSymbol={selectedAsset.symbol}
        onSelect={(asset) => setSelectedSymbol(asset.symbol)}
      />
      <InstrumentDetails asset={selectedAsset} />
      {priceError ? (
        <p
          role="status"
          className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-amber-700 dark:text-amber-300"
        >
          {priceError} Retrying automatically.
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedAsset.iconUrl}
                alt={selectedAsset.symbol}
                className="h-11 w-11 rounded-lg border border-border bg-muted object-contain"
              />
              <div>
                <h2 className="text-lg font-semibold text-foreground">
                  {selectedAsset.symbol}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {selectedAsset.name}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xl font-semibold tabular-nums text-foreground">
                {selectedAsset.price > 0
                  ? `${selectedAsset.currency ? `${selectedAsset.currency} ` : ""}${selectedAsset.price.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: selectedAsset.category === "crypto" ? 4 : 2,
                    })}`
                  : "—"}
              </p>
              <p
                className={cn(
                  "text-sm font-medium tabular-nums",
                  selectedAsset.changePercent >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-red-600 dark:text-red-400",
                )}
              >
                {selectedAsset.price > 0 ? (
                  <>
                    {selectedAsset.changePercent >= 0 ? "+" : ""}
                    {selectedAsset.changePercent.toFixed(2)}%
                  </>
                ) : (
                  "Loading…"
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {CHART_INTERVALS.map((interval) => (
              <button
                key={interval}
                type="button"
                onClick={() => setChartInterval(interval)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-xs font-semibold transition",
                  chartInterval === interval
                    ? "border-brand bg-brand text-brand-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {interval}
              </button>
            ))}
          </div>

          <TradingViewWidget
            assetSymbol={selectedAsset.symbol}
            symbol={selectedAsset.tradingViewSymbol}
            interval={CHART_INTERVAL_MAP[chartInterval]}
            currency={selectedAsset.currency}
          />

          <TradesList openTrades={openTrades} history={history} />
        </div>

        <div className="lg:col-span-1">
          <TradePanel
            balance={balance}
            currentPrice={selectedAsset.price}
            currency={selectedAsset.currency}
            onPlaceTrade={handlePlaceTrade}
          />
        </div>
      </div>
    </div>
  );
}
