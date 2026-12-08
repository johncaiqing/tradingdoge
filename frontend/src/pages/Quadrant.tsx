import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchQuadrant, QuadrantItem } from '../api';
import './Quadrant.css';

const WIDTH = 900;
const HEIGHT = 600;
const MARGIN = { top: 36, right: 28, bottom: 60, left: 56 };
const PLOT_W = WIDTH - MARGIN.left - MARGIN.right;
const PLOT_H = HEIGHT - MARGIN.top - MARGIN.bottom;
const CX = MARGIN.left + PLOT_W / 2;
const CY = MARGIN.top + PLOT_H / 2;

const STOCK_COLOR = '#2563eb';
const CRYPTO_COLOR = '#7c3aed';

const Quadrant: React.FC = () => {
  const [items, setItems] = useState<QuadrantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<QuadrantItem | null>(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const navigate = useNavigate();

  useEffect(() => {
    fetchQuadrant()
      .then(data => {
        setItems(data.items);
        setLoading(false);
      })
      .catch(() => {
        setError('加载失败');
        setLoading(false);
      });
  }, []);

  const scales = useMemo(() => {
    if (items.length === 0) return null;
    const momentum = items.map(i => i.momentum);
    const pos = items.map(i => i.trendPosition);
    const xMax = Math.max(Math.abs(Math.min(...momentum)), Math.abs(Math.max(...momentum))) * 1.15;
    const ySpread = Math.max(Math.abs(Math.min(...pos) - 0.5), Math.abs(Math.max(...pos) - 0.5)) * 1.15;
    return { xRange: Math.max(xMax, 5), yRange: Math.max(ySpread, 0.35) };
  }, [items]);

  const xPixel = (momentum: number) => {
    if (!scales) return CX;
    const px = CX + (momentum / scales.xRange) * (PLOT_W / 2);
    return Math.max(MARGIN.left + 6, Math.min(WIDTH - MARGIN.right - 6, px));
  };
  const yPixel = (pos: number) => {
    if (!scales) return CY;
    const py = CY - ((pos - 0.5) / scales.yRange) * (PLOT_H / 2);
    return Math.max(MARGIN.top + 6, Math.min(HEIGHT - MARGIN.bottom - 6, py));
  };

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  if (error) {
    return <div className="loading">{error}</div>;
  }

  const dotColor = (type: string) => (type === 'crypto' ? CRYPTO_COLOR : STOCK_COLOR);

  return (
    <div className="quadrant-page">
      <h1 className="page-title">Screener</h1>

      <div className="quadrant-legend">
        <span className="legend-item"><span className="legend-dot" style={{ background: STOCK_COLOR }} />Stock</span>
        <span className="legend-item"><span className="legend-dot" style={{ background: CRYPTO_COLOR }} />Crypto</span>
      </div>

      <div className="quadrant-wrap">
        <svg
          className="quadrant-svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          onMouseLeave={() => setHover(null)}
        >
          {/* 右上「买入候选」高亮 */}
          <rect x={CX} y={MARGIN.top} width={PLOT_W / 2} height={PLOT_H / 2} className="quadrant-buy-bg" />

          {/* 坐标轴 */}
          <line x1={CX} y1={MARGIN.top} x2={CX} y2={HEIGHT - MARGIN.bottom} className="axis-line" />
          <line x1={MARGIN.left} y1={CY} x2={WIDTH - MARGIN.right} y2={CY} className="axis-line" />
          <rect x={MARGIN.left} y={MARGIN.top} width={PLOT_W} height={PLOT_H} className="axis-border" />

          {/* 数据点 */}
          {items.map(item => (
            <circle
              key={item.symbol}
              cx={xPixel(item.momentum)}
              cy={yPixel(item.trendPosition)}
              r={hover?.symbol === item.symbol ? 8 : 6}
              fill={dotColor(item.type)}
              className="quadrant-dot"
              onMouseEnter={e => {
                setHover(item);
                setMouse({ x: e.clientX, y: e.clientY });
              }}
              onMouseMove={e => setMouse({ x: e.clientX, y: e.clientY })}
              onClick={() => navigate(`/stock/${item.symbol}`)}
            />
          ))}

          {/* 象限角标 */}
          <text x={CX + 14} y={MARGIN.top + 26} className="quadrant-label buy">买入候选</text>
          <text x={MARGIN.left + 14} y={MARGIN.top + 26} className="quadrant-label">高位滞涨</text>
          <text x={CX + 14} y={HEIGHT - MARGIN.bottom - 12} className="quadrant-label">低位反弹</text>
          <text x={MARGIN.left + 14} y={HEIGHT - MARGIN.bottom - 12} className="quadrant-label">弱势回避</text>

          {/* X 轴刻度 */}
          {scales && (
            <>
              <text x={MARGIN.left} y={HEIGHT - MARGIN.bottom + 22} className="axis-tick" textAnchor="middle">{`-${scales.xRange.toFixed(0)}%`}</text>
              <text x={CX} y={HEIGHT - MARGIN.bottom + 22} className="axis-tick" textAnchor="middle">0%</text>
              <text x={WIDTH - MARGIN.right} y={HEIGHT - MARGIN.bottom + 22} className="axis-tick" textAnchor="middle">{`+${scales.xRange.toFixed(0)}%`}</text>
              <text x={WIDTH - MARGIN.right - 2} y={HEIGHT - MARGIN.bottom + 40} className="axis-title" textAnchor="end">动量 (20日涨跌幅)</text>
            </>
          )}

          {/* Y 轴刻度 */}
          {scales && (
            <>
              <text x={MARGIN.left - 10} y={MARGIN.top + 4} className="axis-tick" textAnchor="end">{(0.5 + scales.yRange).toFixed(2)}</text>
              <text x={MARGIN.left - 10} y={CY + 4} className="axis-tick" textAnchor="end">0.50</text>
              <text x={MARGIN.left - 10} y={HEIGHT - MARGIN.bottom + 4} className="axis-tick" textAnchor="end">{(0.5 - scales.yRange).toFixed(2)}</text>
              <text x={16} y={CY} className="axis-title" textAnchor="middle" transform={`rotate(-90 16 ${CY})`}>趋势带位置</text>
            </>
          )}
        </svg>

        {/* tooltip */}
        {hover && (
          <div className="quadrant-tooltip" style={{ left: mouse.x + 16, top: mouse.y + 16 }}>
            <div className="tip-symbol">{hover.symbol}</div>
            <div className="tip-name">{hover.name}</div>
            <div className="tip-row"><span>价格</span><span>{hover.price.toFixed(2)}</span></div>
            <div className="tip-row"><span>动量</span><span>{hover.momentum >= 0 ? '+' : ''}{hover.momentum.toFixed(2)}%</span></div>
            <div className="tip-row"><span>趋势位置</span><span>{hover.trendPosition.toFixed(2)}</span></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Quadrant;
