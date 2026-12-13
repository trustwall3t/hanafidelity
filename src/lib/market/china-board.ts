export const CHINA_MARKET_BOARDS = [
  {
    id: "shanghai-main",
    label: "Shanghai Main Board",
    description: "Large and established companies listed in Shanghai.",
  },
  {
    id: "star",
    label: "STAR Market",
    description: "Shanghai-listed science, technology, and innovation companies.",
  },
  {
    id: "shenzhen-main",
    label: "Shenzhen Main Board",
    description: "Established companies listed on Shenzhen's main board.",
  },
  {
    id: "chinext",
    label: "ChiNext (Growth Enterprise Market)",
    description: "Shenzhen-listed innovative and growth-oriented companies.",
  },
] as const;

export type ChinaMarketBoard = (typeof CHINA_MARKET_BOARDS)[number]["id"];
export type AsiaBoardFilter = "all" | ChinaMarketBoard;

const CHINA_MARKET_BOARD_IDS = new Set<string>(
  CHINA_MARKET_BOARDS.map((board) => board.id),
);

export function isChinaMarketBoard(value: string): value is ChinaMarketBoard {
  return CHINA_MARKET_BOARD_IDS.has(value);
}

export function chinaMarketBoardForSymbol(
  symbol: string,
): ChinaMarketBoard | null {
  const [ticker, exchange] = symbol.toUpperCase().split(".");
  if (!ticker || !exchange) return null;

  if (exchange === "SS") {
    return /^(688|689)/.test(ticker) ? "star" : "shanghai-main";
  }
  if (exchange === "SZ") {
    return /^(300|301)/.test(ticker) ? "chinext" : "shenzhen-main";
  }
  return null;
}

export function isInAsiaBoard(symbol: string, board: AsiaBoardFilter): boolean {
  return board === "all" || chinaMarketBoardForSymbol(symbol) === board;
}
