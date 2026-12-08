import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { fetchStockData, OHLCV, Interval, INTERVALS } from '../api';
import StockChart, { FibLevel } from '../components/Chart';
import './StockDetail.css';

const INTERVAL_LABELS: Record<Interval, string> = {
  '4h': '4H',
  '1day': '日',
  '1week': '周'
};

// 斐波那契回撤 + 扩展位（ratio 为相对 low→high 区间的比例）
const FIB_RATIOS: { ratio: number; color: string }[] = [
  { ratio: -0.618, color: '#FB8C00' },
  { ratio: -0.272, color: '#FB8C00' },
  { ratio: 0, color: '#888888' },
  { ratio: 0.236, color: '#2962FF' },
  { ratio: 0.382, color: '#2962FF' },
  { ratio: 0.5, color: '#2962FF' },
  { ratio: 0.618, color: '#2962FF' },
  { ratio: 0.786, color: '#2962FF' },
  { ratio: 1, color: '#888888' },
  { ratio: 1.272, color: '#FB8C00' },
  { ratio: 1.618, color: '#FB8C00' },
  { ratio: 2.618, color: '#FB8C00' }
];

// 从 qb 状态翻转推导趋势转折点，取最近两个转折点构成一段 swing，计算斐波那契价位
function buildFibLevels(data: OHLCV[]): FibLevel[] {
  const turns: { price: number }[] = [];
  let prev = 0;
  for (const d of data) {
    if ((prev === 1 && d.qb === -1) || (prev === -1 && d.qb === 1)) {
      turns.push({ price: d.close });
    }
    prev = d.qb;
  }
  if (turns.length < 2) return [];
  const p1 = turns[turns.length - 2].price;
  const p2 = turns[turns.length - 1].price;
  const low = Math.min(p1, p2);
  const high = Math.max(p1, p2);

  return FIB_RATIOS.map(({ ratio, color }) => {
    const price = low + ratio * (high - low);
    return { price, title: `${ratio} · ${price.toFixed(2)}`, color };
  });
}

export const StockDetail: React.FC = () => {
  const { symbol } = useParams<{ symbol: string }>();
  const [interval, setInterval] = useState<Interval>('4h');
  const [data, setData] = useState<OHLCV[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!symbol) return;

    setLoading(true);
    fetchStockData(symbol, interval).then(stockData => {
      setData(stockData.data);
      setLoading(false);
    });
  }, [symbol, interval]);

  // 转换数据格式给Chart使用
  const chartData = data.map(d => ({
    time: Math.floor(new Date(d.datetime).getTime() / 1000) as any,
    open: d.open,
    high: d.high,
    low: d.low,
    close: d.close
  }));

  const buildLine = (field: 'smma') =>
    data
      .filter(d => d[field] !== null)
      .map(d => ({
        time: Math.floor(new Date(d.datetime).getTime() / 1000) as any,
        value: d[field]!
      }));

  const band1Color = (qb: number) =>
    qb === 1 ? '#C9E7CA' : qb === -1 ? '#FAB6B6' : 'rgba(0, 0, 0, 0.06)';

  const buildBand = (topField: 'up1' | 'up2', bottomField: 'low1' | 'low2', colorFn: (d: OHLCV) => string, lineColor: string) =>
    data
      .filter(d => d[topField] !== null && d[bottomField] !== null)
      .map(d => ({
        time: Math.floor(new Date(d.datetime).getTime() / 1000) as any,
        top: d[topField]!,
        bottom: d[bottomField]!,
        color: colorFn(d),
        lineColor
      }));

  const band1 = buildBand('up1', 'low1', d => band1Color(d.qb), '#FFC107');
  const band2 = buildBand('up2', 'low2', () => '#DFE8FF', '#2962FF');

  const fibLevels = buildFibLevels(data);

  return (
    <div className="stock-detail">
      <Link to="/" className="back-link">
        ← Back
      </Link>

      <div className="detail-header">
        <h1 className="detail-symbol">{symbol}</h1>
        <div className="interval-selector">
          {INTERVALS.map(int => (
            <button
              key={int}
              className={`interval-btn ${interval === int ? 'active' : ''}`}
              onClick={() => setInterval(int)}
            >
              {INTERVAL_LABELS[int]}
            </button>
          ))}
        </div>
      </div>

      <div className="detail-content">
        <div className="detail-main">
          <div className="chart-container">
            {loading ? (
              <div className="loading">Loading chart...</div>
            ) : (
              <StockChart
                data={chartData}
                smma={buildLine('smma')}
                band1={band1}
                band2={band2}
                fibLevels={fibLevels}
              />
            )}
            <div className="chart-watermark">Tradingdoge.com</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StockDetail;