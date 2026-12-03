import { OHLCV, Signal, Interval, CRYPTO_SYMBOLS } from './types';
import { insertSignal, signalExists, getStockData, getSignals } from './database';
import { notifyAllBSignal } from './notifier';

// 计算简单移动平均线
export function calculateSMA(data: OHLCV[], period: number): (number | null)[] {
  const sma: (number | null)[] = [];

  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      sma.push(null);
    } else {
      let sum = 0;
      for (let j = 0; j < period; j++) {
        sum += data[i - j].close;
      }
      sma.push(sum / period);
    }
  }

  return sma;
}

// 指数移动平均线（数组版，null 表示窗口未满）
// 与 Pine 的 ta.ema 一致：prev 为 na 时用 SMA 重新播种，从而能从 na 中恢复。
function emaSeries(src: (number | null)[], period: number): (number | null)[] {
  const ema: (number | null)[] = [];
  const alpha = 2 / (period + 1);

  for (let i = 0; i < src.length; i++) {
    if (i < period - 1) {
      ema.push(null);
      continue;
    }
    const prev = ema[i - 1];
    if (prev === null) {
      let sum = 0;
      let ok = true;
      for (let j = 0; j < period; j++) {
        const v = src[i - j];
        if (v === null) { ok = false; break; }
        sum += v;
      }
      ema.push(ok ? sum / period : null);
    } else {
      const cur = src[i];
      ema.push(cur === null ? null : alpha * cur + (1 - alpha) * prev);
    }
  }

  return ema;
}

// 计算指数移动平均线
export function calculateEMA(data: OHLCV[], period: number): (number | null)[] {
  return emaSeries(data.map(d => d.close), period);
}

// ============ XYZ 趋势指标 ============
// DEMA(7) → Gaussian(4,σ2) → SMMA(12) 得到趋势线，再以 stdev(30) 构造上下轨。

const DEMA_LEN = 7;
const GAUSS_LEN = 4;
const GAUSS_SIGMA = 2.0;
const SMMA_LEN = 12;
const SD_LEN = 30;
const SD_MULT_UP = 2.5;
const SD_MULT_DN = 1.8;

// DEMA = 2*EMA(src) - EMA(EMA(src))
function demaSeries(src: (number | null)[], len: number): (number | null)[] {
  const e1 = emaSeries(src, len);
  const e2 = emaSeries(e1, len);
  return src.map((_, i) => {
    const a = e1[i];
    const b = e2[i];
    return a === null || b === null ? null : 2 * a - b;
  });
}

// 高斯加权平滑（对最近 len 根加权，中心在 (len-1)/2）
function gaussianFilter(src: (number | null)[], len: number, sigma: number): (number | null)[] {
  const out: (number | null)[] = [];
  const center = (len - 1) / 2;

  for (let i = 0; i < src.length; i++) {
    if (i < len - 1) {
      out.push(null);
      continue;
    }
    let sumW = 0;
    let sumVW = 0;
    let ok = true;
    for (let j = 0; j < len; j++) {
      const v = src[i - j];
      if (v === null) { ok = false; break; }
      const w = Math.exp(-0.5 * Math.pow((j - center) / sigma, 2));
      sumW += w;
      sumVW += v * w;
    }
    out.push(ok ? sumVW / sumW : null);
  }

  return out;
}

// SMMA：冷启动时用 dema 种子，之后按 RMA 递推（对应 Pine 的 F_SMMA）
function smmaSeries(src: (number | null)[], len: number): (number | null)[] {
  const out: (number | null)[] = [];
  const alpha = 1 / len;
  const dema = demaSeries(src, len);

  for (let i = 0; i < src.length; i++) {
    if (i < len - 1) {
      out.push(src[i]);
    } else {
      const prev = out[i - 1];
      if (prev === null) {
        out.push(dema[i]);
      } else {
        const cur = src[i];
        out.push(cur === null ? null : (cur - prev) * alpha + prev);
      }
    }
  }

  return out;
}

// 总体标准差（对应 Pine 的 ta.stdev）
function stdevSeries(src: (number | null)[], len: number): (number | null)[] {
  const out: (number | null)[] = [];

  for (let i = 0; i < src.length; i++) {
    if (i < len - 1) {
      out.push(null);
      continue;
    }
    let sum = 0;
    let ok = true;
    for (let j = 0; j < len; j++) {
      const v = src[i - j];
      if (v === null) { ok = false; break; }
      sum += v;
    }
    if (!ok) { out.push(null); continue; }

    const mean = sum / len;
    let sq = 0;
    for (let j = 0; j < len; j++) {
      const v = src[i - j] as number;
      sq += (v - mean) * (v - mean);
    }
    out.push(Math.sqrt(sq / len));
  }

  return out;
}

interface XYZSeries {
  smma: (number | null)[];
  longV: (number | null)[];
  shortV: (number | null)[];
  qb: number[]; // 1=多，-1=空，0=观望
}

// 计算 XYZ 趋势带的 SMMA 趋势线、上下轨与 QB 状态
export function computeXYZ(data: OHLCV[]): XYZSeries {
  const closes = data.map(d => d.close);

  const dema = demaSeries(closes, DEMA_LEN);
  const gauss = gaussianFilter(dema, GAUSS_LEN, GAUSS_SIGMA);
  const smma = smmaSeries(gauss, SMMA_LEN);
  const sd = stdevSeries(smma, SD_LEN);

  const longV: (number | null)[] = smma.map((s, i) =>
    s === null || sd[i] === null ? null : s + sd[i]! * SD_MULT_UP
  );
  const shortV: (number | null)[] = smma.map((s, i) =>
    s === null || sd[i] === null ? null : s - sd[i]! * SD_MULT_DN
  );

  const qb: number[] = [];
  let state = 0;
  for (let i = 0; i < data.length; i++) {
    const lv = longV[i];
    const sv = shortV[i];
    if (lv !== null && sv !== null) {
      const close = closes[i];
      if (close > lv) state = 1;
      else if (close < sv) state = -1;
    }
    qb.push(state);
  }

  return { smma, longV, shortV, qb };
}

// 基于 XYZ 趋势带生成信号（QB 状态机：1=多，-1=空，0=观望）
export function detectXYZSignals(
  symbol: string,
  interval: string,
  data: OHLCV[]
): Signal[] {
  const signals: Signal[] = [];
  const { longV, shortV, qb } = computeXYZ(data);

  for (let i = 0; i < data.length; i++) {
    if (longV[i] === null || shortV[i] === null) continue;
    const price = data[i].close;
    if (qb[i] === 1) {
      signals.push({ symbol, interval, signal_type: 'B', datetime: data[i].datetime, price });
    } else if (qb[i] === -1) {
      signals.push({ symbol, interval, signal_type: 'S', datetime: data[i].datetime, price });
    }
  }

  return signals;
}

export interface TrendTransition {
  symbol: string;
  interval: string;
  direction: 'GREEN_TO_RED' | 'RED_TO_GREEN';
  datetime: string;
  price: number;
}

// 检测趋势带 qb 状态翻转：绿(1)→红(-1)、红(-1)→绿(1)
export function detectTrendTransitions(symbol: string, interval: string, candles: CandleWithMA[]): TrendTransition[] {
  const out: TrendTransition[] = [];
  let prev = 0;
  for (const c of candles) {
    if (prev === 1 && c.qb === -1) {
      out.push({ symbol, interval, direction: 'GREEN_TO_RED', datetime: c.datetime, price: c.close });
    } else if (prev === -1 && c.qb === 1) {
      out.push({ symbol, interval, direction: 'RED_TO_GREEN', datetime: c.datetime, price: c.close });
    }
    prev = c.qb;
  }
  return out;
}

// 处理股票数据并生成信号
export async function processStockData(symbol: string, interval: string): Promise<void> {
  const data = await getStockData(symbol, interval, 400);

  if (data.length < 130) {
    console.log(`Not enough data for ${symbol}/${interval}: ${data.length} records`);
    return;
  }

  const signals = detectXYZSignals(symbol, interval, data);

  if (signals.length > 0) {
    console.log(`Found ${signals.length} new signals for ${symbol}/${interval}`);

    for (const signal of signals) {
      await insertSignal(signal);
      console.log(`  ${signal.datetime} ${signal.signal_type} at ${signal.price}`);
    }

    // 处理完 1day 信号后，检查是否需要发送全 B/全 S 通知
    if (interval === '1day') {
      await checkAndNotifyAllBSignal(symbol);
    }
  }
}

// 把数据源的 naive datetime 转成 UTC ISO 8601（Z 结尾），消除前端时区解析歧义。
// 股票(Twelvedata)是美东时间 America/New_York；加密(Binance)已是 UTC。
function normalizeDatetime(datetime: string, isCrypto: boolean): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?$/.exec(datetime);
  if (!m) return datetime;
  const [, y, mo, d, hh = '0', mm = '0', ss = '0'] = m;

  if (isCrypto) {
    return `${y}-${mo}-${d}T${hh}:${mm}:${ss}Z`;
  }

  // 美东墙上时间：先当作 UTC 组装成名义值，再按当时的美东偏移转回真实 UTC
  const nominalUtc = Date.UTC(+y, +mo - 1, +d, +hh, +mm, +ss);
  const offsetMin = tzOffsetMinutes(new Date(nominalUtc), 'America/New_York');
  return new Date(nominalUtc - offsetMin * 60000).toISOString();
}

function tzOffsetMinutes(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const parts = dtf.formatToParts(date);
  const pick = (t: string) => Number(parts.find(p => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(pick('year'), pick('month') - 1, pick('day'), pick('hour'), pick('minute'), pick('second'));
  return Math.round((asUtc - date.getTime()) / 60000);
}

// 获取带均线的K线数据
export interface CandleWithMA {
  datetime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ma20: number | null;
  ma60: number | null;
  ma120: number | null;
  ema20: number | null;
  ema60: number | null;
  ema120: number | null;
  smma: number | null;
  longV: number | null;
  shortV: number | null;
  qb: number;
  up1: number | null;
  low1: number | null;
  up2: number | null;
  low2: number | null;
}

export async function getCandlesWithMA(symbol: string, interval: string, limit?: number): Promise<CandleWithMA[]> {
  const data = await getStockData(symbol, interval, limit);
  const isCrypto = CRYPTO_SYMBOLS.has(symbol);
  const ma20 = calculateSMA(data, 20);
  const ma60 = calculateSMA(data, 60);
  const ma120 = calculateSMA(data, 120);
  const ema20 = calculateEMA(data, 20);
  const ema60 = calculateEMA(data, 60);
  const ema120 = calculateEMA(data, 120);
  const xyz = computeXYZ(data);
  const up1 = emaSeries(data.map(d => d.high), 25);
  const low1 = emaSeries(data.map(d => d.low), 25);
  const up2 = emaSeries(data.map(d => d.high), 90);
  const low2 = emaSeries(data.map(d => d.low), 90);

  return data.map((d, i) => ({
    datetime: normalizeDatetime(d.datetime, isCrypto),
    open: d.open,
    high: d.high,
    low: d.low,
    close: d.close,
    volume: d.volume,
    ma20: ma20[i],
    ma60: ma60[i],
    ma120: ma120[i],
    ema20: ema20[i],
    ema60: ema60[i],
    ema120: ema120[i],
    smma: xyz.smma[i],
    longV: xyz.longV[i],
    shortV: xyz.shortV[i],
    qb: xyz.qb[i],
    up1: up1[i],
    low1: low1[i],
    up2: up2[i],
    low2: low2[i]
  }));
}

// 检查并发送全 B/全 S 信号通知
export async function checkAndNotifyAllBSignal(symbol: string): Promise<void> {
  const intervals = ['1h', '2h', '4h', '1day', '1week'];
  const latestSignals: { [key: string]: string | null } = {};

  // 获取每个时间周期的最新信号
  for (const interval of intervals) {
    const signals = await getSignals(symbol, 3); // 最近3天
    const filtered = signals.filter(s => s.interval === interval);
    latestSignals[interval] = filtered.length > 0 ? filtered[0].signal_type : null;
  }

  // 检查是否全 B 或全 S
  const signalValues = Object.values(latestSignals).filter(s => s !== null) as string[];
  if (signalValues.length < intervals.length) {
    return; // 信号不足，不发送通知
  }

  const allB = signalValues.every(s => s === 'B');
  const allS = signalValues.every(s => s === 'S');

  if (allB) {
    // 获取当前价格
    const data = await getStockData(symbol, '1day', 1);
    const price = data.length > 0 ? data[data.length - 1].close : 0;
    console.log(`All B signals detected for ${symbol}, sending notification...`);
    await notifyAllBSignal(symbol, 'B', price);
  } else if (allS) {
    const data = await getStockData(symbol, '1day', 1);
    const price = data.length > 0 ? data[data.length - 1].close : 0;
    console.log(`All S signals detected for ${symbol}, sending notification...`);
    await notifyAllBSignal(symbol, 'S', price);
  }
}