export type Timeframe = '1h' | '4h' | '1d';
export type Side = 'LONG' | 'SHORT';
export type Market = 'crypto' | 'stocks';
export type Currency = 'EUR' | 'USD';
export type Source = 'binance' | 'twelvedata' | 'csv' | 'demo';

export interface Candle {
  /** Apertura della candela, secondi UTC */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** null quando la fonte non fornisce il volume (es. oro spot) */
  volume: number | null;
}

export interface Asset {
  id: string;
  symbol: string;
  name: string;
  market: Market;
  quote: Currency;
}

export interface Dataset {
  /** Solo candele CHIUSE: i segnali non usano mai la candela in formazione */
  candles: Candle[];
  /** Candela in formazione, se la fonte la fornisce */
  live: Candle | null;
  lastPrice: number;
  /** true se lastPrice e' aggiornato, false se e' l'ultima chiusura disponibile */
  isLive: boolean;
  source: Source;
  tfSeconds: number;
  fetchedAt: number;
}

export type LoadState =
  | { status: 'loading'; data?: Dataset }
  | { status: 'ready'; data: Dataset }
  | { status: 'error'; message: string; data?: Dataset };

export interface Settings {
  currency: Currency;
  initialCapital: number;
  riskPct: number;
  maxLeverage: number;
  fractionalStocks: boolean;
  stopMode: 'atr' | 'swing';
  atrMult: number;
  swingLookback: number;
  minScore: number;
  allowShort: boolean;
  feePct: number;
  slippagePct: number;
  timeframe: Timeframe;
  /** Dollari per 1 euro. null = sconosciuto: mai inventato */
  eurUsd: number | null;
  eurUsdManual: boolean;
  twelveDataKey: string;
}

export interface RuleResult {
  id: string;
  label: string;
  detail: string;
  weight: number;
  outcome: 'pass' | 'fail' | 'na';
  mandatory: boolean;
}

export interface TradePlan {
  side: Side;
  orderType: 'market' | 'limit';
  entry: number;
  stop: number;
  tp1: number;
  tp2: number;
  stopNote: string;
}

export interface Signal {
  state: Side | 'FLAT';
  /** Direzione con il punteggio piu' alto, anche quando lo stato e' FLAT */
  bias: Side | null;
  score: number;
  setup: 'breakout' | 'pullback' | null;
  rules: RuleResult[];
  summary: string;
  plan: TradePlan | null;
  candleTime: number | null;
}

export interface TradeExit {
  time: number;
  price: number;
  qty: number;
  reason: 'Stop loss' | 'Breakeven' | 'TP1' | 'TP2' | 'Chiusura manuale' | 'Fine dati';
}

export interface SimTrade {
  side: Side;
  status: 'pending' | 'open' | 'closed' | 'expired';
  orderType: 'market' | 'limit';
  createdAt: number;
  openedAt: number | null;
  closedAt: number | null;
  entry: number;
  qty: number;
  remaining: number;
  initialStop: number;
  stop: number;
  tp1: number;
  tp2: number;
  tp1Done: boolean;
  barsPending: number;
  /** Utile/perdita realizzato al netto delle commissioni, valuta dello strumento */
  realized: number;
  fees: number;
  exits: TradeExit[];
}

export interface PaperTrade extends SimTrade {
  id: string;
  asset: Asset;
  source: Source;
  tfSeconds: number;
  setup: string;
  score: number;
  notes: string;
  /** Moltiplicatore da valuta dello strumento a valuta del conto, fissato all'apertura */
  fx: number;
  accountCurrency: Currency;
  feePct: number;
  slippagePct: number;
  /** Apertura dell'ultima candela gia' elaborata */
  lastCandle: number;
  gap: boolean;
}
