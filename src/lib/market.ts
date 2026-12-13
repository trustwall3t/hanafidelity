export type MarketAsset = {
	id: string;
	symbol: string;
	name: string;
	price: number;
	changePercent: number;
	changeAbsolute: number;
	currency?: string;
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
	image?: string;
	/** Recent prices for mini area charts (oldest → newest). */
	sparkline: number[];
};
