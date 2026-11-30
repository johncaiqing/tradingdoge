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

  const qbColor = (qb: number) => (qb === 1 ? '#00ff88' : qb === -1 ? '#ff4444' : '#888888');

  const buildLine = (field: 'ma20' | 'ma60' | 'ma120' | 'ema20' | 'ema60' | 'ema120' | 'smma' | 'longV' | 'shortV') =>
    data
      .filter(d => d[field] !== null)
      .map(d => {
        const point: { time: any; value: number; color?: string } = {
          time: Math.floor(new Date(d.datetime).getTime() / 1000),
          value: d[field]!
        };
        if (field === 'longV' || field === 'shortV') {
          point.color = qbColor(d.qb);
        }
        return point;
      });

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
                longV={buildLine('longV')}
                shortV={buildLine('shortV')}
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