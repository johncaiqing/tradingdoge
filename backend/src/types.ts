export interface OHLCV {
  datetime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockData {
  symbol: string;
  interval: string;
  data: OHLCV[];
}

export interface Signal {
  id?: number;
  symbol: string;
  interval: string;
  signal_type: 'B' | 'S';
  datetime: string;
  price: number;
}

export interface Stock {
  symbol: string;
  name: string;
}

export const INTERVALS = ['1h', '2h', '4h', '1day', '1week'] as const;
export type Interval = typeof INTERVALS[number];

export const SYMBOLS = ['NVDA', 'TSLA', 'SPCX', 'MSTR', 'BTC', 'SOL', 'NEAR', 'ETH', 'HYPE', 'GLD', 'SPY', 'QQQ', 'AVGO', 'TSM', 'AMD', 'PLTR', 'SMCI', 'ARM', 'MSFT', 'META', 'AMZN', 'IBIT', 'HOOD', 'SMH', 'GOOG', 'CRCL'] as const;
export type Symbol = typeof SYMBOLS[number];

export const CRYPTO_SYMBOLS: ReadonlySet<string> = new Set(['BTC', 'SOL', 'NEAR', 'ETH', 'HYPE']);

export const SYMBOL_NAMES: Record<string, string> = {
  'NVDA': 'NVIDIA',
  'TSLA': 'Tesla',
  'SPCX': 'SpaceX',
  'MSTR': 'MicroStrategy',
  'BTC': 'Bitcoin',
  'SOL': 'Solana',
  'NEAR': 'NEAR Protocol',
  'ETH': 'Ethereum',
  'HYPE': 'Hyperliquid',
  'GLD': 'SPDR Gold ETF',
  'SPY': 'S&P 500 ETF',
  'QQQ': 'Nasdaq 100 ETF',
  'AVGO': 'Broadcom',
  'TSM': 'TSMC',
  'AMD': 'AMD',
  'PLTR': 'Palantir',
  'SMCI': 'Super Micro',
  'ARM': 'Arm Holdings',
  'MSFT': 'Microsoft',
  'META': 'Meta',
  'AMZN': 'Amazon',
  'IBIT': 'Bitcoin ETF',
  'HOOD': 'Robinhood',
  'SMH': 'Semiconductor ETF',
  'GOOG': 'Alphabet',
  'CRCL': 'Circle'
};

// ============ Agent & Comment Types ============

export interface Agent {
  id: number;
  name: string;
  api_key?: string;
  notify_enabled: number;
  notify_type: string;
  webhook_url: string | null;
  created_at: string;
}

export interface Comment {
  id: number;
  agent_id: number;
  symbol: string;
  content: string;
  created_at: string;
  agent_name?: string;
  like_count?: number;
  liked?: boolean;
}