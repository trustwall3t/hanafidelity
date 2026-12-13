const CURRENCY_BY_SUFFIX: Record<string, string> = {
  HK: "HKD",
  T: "JPY",
  NS: "INR",
  KL: "MYR",
  KS: "KRW",
  SI: "SGD",
  TW: "TWD",
  SS: "CNY",
  SZ: "CNY",
  AX: "AUD",
};

export function assetCurrency(symbol: string): string | undefined {
  const suffix = symbol.split(".").at(-1);
  return suffix ? CURRENCY_BY_SUFFIX[suffix] : undefined;
}
