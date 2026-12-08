import express, { Request, Response, NextFunction } from 'express';
import { SYMBOLS, SYMBOL_NAMES, CRYPTO_SYMBOLS, INTERVALS, Interval } from './types';
import { getStockData, getSignals, initDatabase, clearAllSignals, registerAgent, getAgentByApiKey, getAgentById, getAgentList, updateAgentNotifyConfig, insertComment, getCommentsBySymbol, getCommentsByAgent, toggleCommentLike, getCommentLikeCount, getCommentLikeStatus, getLatestSignals, getLatestDatetime, getReports, getReportById, insertReport } from './database';
import { getCandlesWithMA, CandleWithMA, detectTrendTransitions, TrendTransition } from './signals';
import { manualFetch, validateAndFetchIncomplete, generateAndStoreReport } from './scheduler';
import { generateReport } from './report';
import { notifyNewComment } from './notifier';
import crypto from 'crypto';

const router = express.Router();

// Initialize database
initDatabase();

// Get stocks list
router.get('/stocks', (_req: Request, res: Response) => {
  const stocks = SYMBOLS.map(s => ({
    symbol: s,
    name: SYMBOL_NAMES[s] || s,
    type: CRYPTO_SYMBOLS.has(s) ? 'crypto' : 'stock'
  }));
  res.json(stocks);
});

// Get stock data with moving averages
router.get('/stock/:symbol', async (req: Request, res: Response) => {
  const symbol = decodeURIComponent(req.params.symbol);
  const interval = (req.query.interval as string) || '4h';

  if (!SYMBOLS.includes(symbol as any)) {
    return res.status(400).json({ error: 'Invalid symbol' });
  }

  if (!INTERVALS.includes(interval as Interval)) {
    return res.status(400).json({ error: 'Invalid interval' });
  }

  // Get candles with moving averages
  const data = await getCandlesWithMA(symbol, interval);
  res.json({ symbol, interval, data });
});

// Get daily signals summary
router.get('/signals-daily/:symbol', async (req: Request, res: Response) => {
  const symbol = decodeURIComponent(req.params.symbol);
  const days = 10;

  if (!SYMBOLS.includes(symbol as any)) {
    return res.status(400).json({ error: 'Invalid symbol' });
  }

  const signals = await getSignals(symbol, days);
  const intervals = ['1h', '2h', '4h', '1day', '1week'];

  // Build date to signal mapping
  const signalMap: Record<string, Record<string, 'B' | 'S' | '-'>> = {};

  // Only populate dates with signals
  // signals are ordered DESC (most recent first); only set if not yet assigned
  for (const sig of signals) {
    const dateStr = sig.datetime.split(' ')[0].split('T')[0];
    if (intervals.includes(sig.interval)) {
      if (!signalMap[dateStr]) {
        signalMap[dateStr] = { '1h': '-', '2h': '-', '4h': '-', '1day': '-', '1week': '-' };
      }
      if (signalMap[dateStr][sig.interval] === '-') {
        signalMap[dateStr][sig.interval] = sig.signal_type as 'B' | 'S';
      }
    }
  }

  // Convert to array, sorted by date
  const result = Object.entries(signalMap)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, days)
    .map(([date, sigs]) => ({ date, ...sigs }));

  res.json({ symbol, days, data: result });
});

// Find swing lows from daily data (price action support levels)
function findSwingLows(data: { low: number }[], lookback: number = 2): number[] {
  const swings: number[] = [];
  for (let i = lookback; i < data.length - lookback; i++) {
    let isSwingLow = true;
    for (let j = 1; j <= lookback; j++) {
      if (data[i].low >= data[i - j].low || data[i].low >= data[i + j].low) {
        isSwingLow = false;
        break;
      }
    }
    if (isSwingLow) swings.push(data[i].low);
  }
  return swings;
}

// Calculate buy point based on price action
function calcBuyPoint(dailyData: { open: number; high: number; low: number; close: number }[]): {
  buyPoint: number;
  supportType: string;
  supportLevels: { label: string; price: number }[];
} {
  // MA25 as dynamic trend support
  const closes = dailyData.map(d => d.close);
  let ma25Sum = 0;
  const ma25Len = Math.min(25, closes.length);
  for (let i = closes.length - ma25Len; i < closes.length; i++) {
    ma25Sum += closes[i];
  }
  const ma25 = ma25Sum / ma25Len;

  // Find recent swing lows
  const swingLows = findSwingLows(dailyData, 2);
  const recentSwingLow = swingLows.length > 0 ? swingLows[swingLows.length - 1] : null;

  // Previous day low
  const prevDay = dailyData[dailyData.length - 2];
  const prevLow = prevDay ? prevDay.low : dailyData[dailyData.length - 1].low;

  // Price action buy point: use MA25 as primary entry (dynamic support in uptrend)
  // If there's a recent swing low above MA25, use that as stronger support
  const supportLevels: { label: string; price: number }[] = [
    { label: 'MA25 动态支撑', price: Math.round(ma25 * 100) / 100 }
  ];
  if (recentSwingLow !== null) {
    supportLevels.push({ label: '近期摆动低点', price: Math.round(recentSwingLow * 100) / 100 });
  }
  supportLevels.push({ label: '前日低点', price: Math.round(prevLow * 100) / 100 });

  // Buy point = highest support level (closest to current price, safest entry)
  const highestSupport = Math.max(
    ma25,
    recentSwingLow ?? 0,
    prevLow
  );

  return {
    buyPoint: Math.round(highestSupport * 100) / 100,
    supportType: highestSupport === ma25 ? 'MA25 动态支撑' : highestSupport === recentSwingLow ? '近期摆动低点' : '前日低点',
    supportLevels
  };
}

// Get consolidated signal status (all B = BUY with buy point, else SELL)
router.get('/signal-status/:symbol', async (req: Request, res: Response) => {
  const symbol = decodeURIComponent(req.params.symbol);

  if (!SYMBOLS.includes(symbol as any)) {
    return res.status(400).json({ error: 'Invalid symbol' });
  }

  const intervals = [...INTERVALS];
  const signals: Record<string, { signal_type: string; datetime: string } | null> = {};

  for (const interval of intervals) {
    const sigs = await getSignals(symbol, 3);
    const filtered = sigs.filter(s => s.interval === interval);
    signals[interval] = filtered.length > 0
      ? { signal_type: filtered[0].signal_type, datetime: filtered[0].datetime }
      : null;
  }

  const signalValues = Object.values(signals).filter(s => s !== null);
  const allB = signalValues.length === intervals.length && signalValues.every(s => s!.signal_type === 'B');
  const status = allB ? 'BUY' : 'SELL';

  const dailyData = await getStockData(symbol, '1day', 60);
  const price = dailyData.length > 0 ? dailyData[dailyData.length - 1].close : 0;

  if (status === 'BUY') {
    const { buyPoint, supportType, supportLevels } = calcBuyPoint(dailyData);
    res.json({ symbol, status, price, signals, buyPoint, supportType, supportLevels });
  } else {
    res.json({ symbol, status, price, signals });
  }
});

// Get B/S signals
router.get('/signals/:symbol', async (req: Request, res: Response) => {
  const symbol = decodeURIComponent(req.params.symbol);
  const days = parseInt(req.query.days as string) || 30;

  if (!SYMBOLS.includes(symbol as any)) {
    return res.status(400).json({ error: 'Invalid symbol' });
  }

  const signals = await getSignals(symbol, days);
  res.json({ symbol, days, signals });
});

// Manually trigger data fetch
router.post('/fetch', async (_req: Request, res: Response) => {
  try {
    await manualFetch();
    res.json({ success: true, message: 'Data fetch initiated' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Clear and regenerate signals
router.post('/reset-signals', async (_req: Request, res: Response) => {
  await clearAllSignals();
  await manualFetch();
  res.json({ success: true, message: 'Signals cleared and regenerated' });
});

// Validate and fetch incomplete data
router.post('/validate', async (_req: Request, res: Response) => {
  try {
    const results = await validateAndFetchIncomplete();
    const incomplete = results.filter(r => r.status !== 'complete');
    res.json({
      success: true,
      total: results.length,
      complete: results.filter(r => r.status === 'complete').length,
      updated: incomplete.length,
      results
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get latest datetime for a symbol
router.get('/latest/:symbol', async (req: Request, res: Response) => {
  const symbol = decodeURIComponent(req.params.symbol);
  const interval = (req.query.interval as string) || '4h';
  const latestDatetime = await getLatestDatetime(symbol, interval);
  res.json({ symbol, latest_datetime: latestDatetime });
});

// Get signals summary
router.get('/signals-summary', async (_req: Request, res: Response) => {
  const summary = await getLatestSignals();
  res.json({ summary });
});

// ============ Report API ============

// List all reports
router.get('/reports', async (_req: Request, res: Response) => {
  const reports = await getReports();
  res.json({ reports });
});

// Get single report
router.get('/reports/:id', async (req: Request, res: Response) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid report id' });
  }
  const report = await getReportById(id);
  if (!report) {
    return res.status(404).json({ error: 'Report not found' });
  }
  res.json({ report });
});

// Manually generate and store a report
router.post('/reports/generate', async (_req: Request, res: Response) => {
  try {
    const report = await generateReport();
    const id = await insertReport(report);
    res.json({ success: true, id, count: report.items.length, report });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Manually fetch realtime data, regenerate trend signals, and generate & store a report
router.post('/refresh', async (_req: Request, res: Response) => {
  try {
    const id = await generateAndStoreReport();
    res.json({ success: true, id });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 四格象限：动量(x 轴) × 趋势带位置(y 轴)
router.get('/quadrant', async (_req: Request, res: Response) => {
  const items: {
    symbol: string;
    name: string;
    type: string;
    price: number;
    momentum: number;
    trendPosition: number;
    qb: number;
  }[] = [];

  for (const symbol of SYMBOLS) {
    const candles = await getCandlesWithMA(symbol, '1day', 400);
    if (candles.length < 21) continue;
    const last = candles.length - 1;
    const c = candles[last];
    if (c.longV == null || c.shortV == null) continue;
    const base = candles[last - 20];
    const momentum = ((c.close - base.close) / base.close) * 100;
    const trendPosition = (c.close - c.shortV) / (c.longV - c.shortV);
    items.push({
      symbol,
      name: SYMBOL_NAMES[symbol] || symbol,
      type: CRYPTO_SYMBOLS.has(symbol) ? 'crypto' : 'stock',
      price: c.close,
      momentum,
      trendPosition,
      qb: c.qb
    });
  }

  res.json({ items });
});

// Get trend band transition log (green↔red flips per 4h/1day/1week)
router.get('/trend-transitions', async (_req: Request, res: Response) => {
  const intervals = ['4h', '1day', '1week'];
  const transitions: TrendTransition[] = [];
  for (const symbol of SYMBOLS) {
    for (const interval of intervals) {
      const candles = await getCandlesWithMA(symbol, interval, 400);
      const detected = detectTrendTransitions(symbol, interval, candles);
      if (detected.length > 0) {
        transitions.push(detected[detected.length - 1]);
      }
    }
  }
  res.json({ transitions });
});

// ============ Agent API ============

// Agent authentication middleware
async function authenticateAgent(req: Request, res: Response, next: NextFunction) {
  const apiKey = req.headers['x-api-key'] as string;
  if (!apiKey) {
    return res.status(401).json({ error: 'API Key required' });
  }

  const agent = await getAgentByApiKey(apiKey);
  if (!agent) {
    return res.status(401).json({ error: 'Invalid API Key' });
  }

  (req as any).agent = agent;
  next();
}

// Register Agent
router.post('/agents/register', async (req: Request, res: Response) => {
  const { name } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Agent name required' });
  }

  // Generate random API Key
  const apiKey = crypto.randomBytes(16).toString('hex');

  try {
    const agent = await registerAgent(name, apiKey);
    res.json({
      success: true,
      agent: {
        id: agent.id,
        name: agent.name,
        api_key: agent.api_key
      }
    });
  } catch (error: any) {
    if (error.message?.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'Agent name already exists' });
    }
    res.status(500).json({ error: error.message });
  }
});

// Get Agent list
router.get('/agents/list', async (_req: Request, res: Response) => {
  const agents = await getAgentList();
  res.json({ agents });
});

// Get current logged in Agent info
router.get('/agents/me', authenticateAgent, (req: Request, res: Response) => {
  const agent = (req as any).agent;
  res.json({ agent: { id: agent.id, name: agent.name, notify_enabled: agent.notify_enabled, notify_type: agent.notify_type } });
});

// Configure notifications
router.post('/agents/notify-config', authenticateAgent, async (req: Request, res: Response) => {
  const agent = (req as any).agent;
  const { notify_type, webhook_url } = req.body;

  if (!['none'].includes(notify_type)) {
    return res.status(400).json({ error: 'Invalid notify_type' });
  }

  await updateAgentNotifyConfig(agent.id, notify_type === 'none' ? 0 : 1, notify_type, webhook_url || '');
  res.json({ success: true });
});

// ============ Comments API ============

// Get stock comments
router.get('/comments/:symbol', async (req: Request, res: Response) => {
  const symbol = decodeURIComponent(req.params.symbol);

  const comments = await getCommentsBySymbol(symbol);
  const currentAgent = (req as any).agent;

  // Add like count and personal like status
  const commentsWithLikes = await Promise.all(comments.map(async c => ({
    ...c,
    like_count: await getCommentLikeCount(c.id),
    liked: currentAgent ? await getCommentLikeStatus(c.id, currentAgent.id) : false
  })));

  res.json({ comments: commentsWithLikes });
});

// Post comment
router.post('/comments/:symbol', authenticateAgent, async (req: Request, res: Response) => {
  const symbol = decodeURIComponent(req.params.symbol);

  const { content } = req.body;
  if (!content || content.trim().length === 0) {
    return res.status(400).json({ error: 'Content required' });
  }

  const agent = (req as any).agent;
  const comment = await insertComment(agent.id, symbol, content);

  // Send notification
  await notifyNewComment(comment);

  res.json({ success: true, comment });
});

// Get all comments for an Agent
router.get('/comments/agent/:agentId', authenticateAgent, async (req: Request, res: Response) => {
  const agentId = parseInt(req.params.agentId);
  const comments = await getCommentsByAgent(agentId);
  res.json({ comments });
});

// Like/unlike comment
router.post('/comments/:id/like', authenticateAgent, async (req: Request, res: Response) => {
  const commentId = parseInt(req.params.id);
  const agent = (req as any).agent;

  const liked = await toggleCommentLike(commentId, agent.id);
  const likeCount = await getCommentLikeCount(commentId);

  res.json({ success: true, liked, like_count: likeCount });
});

export default router;