import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { fetchStockData, fetchSignalStatus, OHLCV, Interval, INTERVALS, SignalStatus } from '../api';
import StockChart from '../components/Chart';
import './StockDetail.css';

const INTERVAL_LABELS: Record<Interval, string> = {
  '1h': '1H',
  '2h': '2H',
  '4h': '4H',
  '1day': '日',
  '1week': '周'
};

export const StockDetail: React.FC = () => {
  const { symbol } = useParams<{ symbol: string }>();
  const [interval, setInterval] = useState<Interval>('4h');
  const [data, setData] = useState<OHLCV[]>([]);
  const [signalStatus, setSignalStatus] = useState<SignalStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!symbol) return;

    setLoading(true);
    Promise.all([
      fetchStockData(symbol, interval),
      fetchSignalStatus(symbol)
    ]).then(([stockData, status]) => {
      setData(stockData.data);
      setSignalStatus(status);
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

  const bandFillColor = (qb: number) =>
    qb === 1 ? 'rgba(5, 150, 105, 0.22)' : qb === -1 ? 'rgba(220, 38, 38, 0.22)' : 'rgba(0, 0, 0, 0.06)';

  const buildLine = (field: 'ma20' | 'ma60' | 'ma120' | 'ema20' | 'ema60' | 'ema120' | 'smma') =>
    data
      .filter(d => d[field] !== null)
      .map(d => ({
        time: Math.floor(new Date(d.datetime).getTime() / 1000) as any,
        value: d[field]!
      }));

  const band = (() => {
    const upper: Array<{ time: any; value: number; topColor: string; bottomColor: string; lineColor: string }> = [];
    const lower: Array<{ time: any; value: number; topColor: string; bottomColor: string; lineColor: string }> = [];
    const upper2: Array<{ time: any; value: number; topColor: string; bottomColor: string; lineColor: string }> = [];
    const lower2: Array<{ time: any; value: number; topColor: string; bottomColor: string; lineColor: string }> = [];
    for (const d of data) {
      if (d.up1 === null || d.low1 === null) continue;
      const time = Math.floor(new Date(d.datetime).getTime() / 1000);
      const fill = bandFillColor(d.qb);
      upper.push({ time, value: d.up1, topColor: fill, bottomColor: fill, lineColor: 'transparent' });
      lower.push({ time, value: d.low1, topColor: '#ffffff', bottomColor: '#ffffff', lineColor: 'transparent' });
    }
    for (const d of data) {
      if (d.up2 === null || d.low2 === null) continue;
      const time = Math.floor(new Date(d.datetime).getTime() / 1000);
      upper2.push({ time, value: d.up2, topColor: 'rgba(33, 150, 243, 0.15)', bottomColor: 'rgba(33, 150, 243, 0.15)', lineColor: 'transparent' });
      lower2.push({ time, value: d.low2, topColor: '#ffffff', bottomColor: '#ffffff', lineColor: 'transparent' });
    }
    return { upper, lower, upper2, lower2 };
  })();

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
                ma20={buildLine('ma20')}
                ma60={buildLine('ma60')}
                ma120={buildLine('ma120')}
                ema20={buildLine('ema20')}
                ema60={buildLine('ema60')}
                ema120={buildLine('ema120')}
                smma={buildLine('smma')}
                bandUpper={band.upper}
                bandLower={band.lower}
                bandUpper2={band.upper2}
                bandLower2={band.lower2}
              />
            )}
            <div className="chart-watermark">Tradingdoge.com</div>
          </div>
        </div>

        <div className="detail-sidebar">
          {signalStatus && (
            <div className={`signal-badge ${signalStatus.status === 'BUY' ? 'signal-badge-buy' : 'signal-badge-sell'}`}>
              <div className="signal-badge-label">
                {signalStatus.status === 'BUY' ? '买点' : '卖出'}
              </div>
              {signalStatus.status === 'BUY' && signalStatus.buyPoint != null ? (
                <>
                  <div className="signal-badge-buy-point">
                    ${signalStatus.buyPoint.toFixed(2)}
                  </div>
                  <div className="signal-badge-support">
                    {signalStatus.supportType}
                  </div>
                  {signalStatus.supportLevels && (
                    <div className="signal-badge-levels">
                      {signalStatus.supportLevels.map(l => (
                        <div key={l.label} className="signal-level-row">
                          <span className="signal-level-label">{l.label}</span>
                          <span className="signal-level-price">${l.price.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="signal-badge-price">
                  当前 ${signalStatus.price.toFixed(2)}
                </div>
              )}
              <div className="signal-badge-details">
                {INTERVALS.map(tf => (
                  <span key={tf} className={`signal-dot ${signalStatus.signals[tf]?.signal_type === 'B' ? 'dot-b' : 'dot-s'}`}>
                    {INTERVAL_LABELS[tf]} {signalStatus.signals[tf]?.signal_type || '-'}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StockDetail;