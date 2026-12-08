import React from 'react';
import type { UTCTimestamp } from 'lightweight-charts';

export interface LineData {
  time: UTCTimestamp;
  value: number;
  color?: string;
}

export interface BandPoint {
  time: UTCTimestamp;
  top: number;
  bottom: number;
  color: string;
  lineColor: string;
}

export interface FibLevel {
  price: number;
  title: string;
  color: string;
}

interface ChartProps {
  data: Array<{
    time: UTCTimestamp;
    open: number;
    high: number;
    low: number;
    close: number;
  }>;
  smma: LineData[];
  band1: BandPoint[];
  band2: BandPoint[];
  fibLevels: FibLevel[];
}

const SMMA_COLOR = '#111827';

// 在 K 线序列上绘制斐波那契水平价格线（全宽 + 右侧价格轴标签）
function setFibLevels(series: any, levels: FibLevel[], fibLinesRef: { current: any[] }) {
  if (!series) return;
  fibLinesRef.current.forEach(line => series.removePriceLine(line));
  fibLinesRef.current = levels.map(lv =>
    series.createPriceLine({
      price: lv.price,
      color: lv.color,
      lineWidth: 1,
      lineStyle: 2, // dashed
      axisLabelVisible: true,
      title: lv.title
    })
  );
}

// 用 canvas primitive 绘制可重叠的填充色带：两条带各自独立填充，互不擦除。
function createBandPrimitive() {
  let series: any = null;
  let chart: any = null;
  let b1: BandPoint[] = [];
  let b2: BandPoint[] = [];

  const fillQuad = (
    ctx: CanvasRenderingContext2D,
    x1: number, x2: number,
    yt1: number, yt2: number,
    yb1: number, yb2: number,
    color: string
  ) => {
    if (color === 'transparent') return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, yt1);
    ctx.lineTo(x2, yt2);
    ctx.lineTo(x2, yb2);
    ctx.lineTo(x1, yb1);
    ctx.closePath();
    ctx.fill();
  };

  const drawBand = (ctx: CanvasRenderingContext2D, pts: BandPoint[], width: number) => {
    if (!chart || !series || pts.length < 2) return;
    const ts = chart.timeScale();
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const x1 = ts.timeToCoordinate(a.time);
      const x2 = ts.timeToCoordinate(b.time);
      if (x1 == null || x2 == null) continue;
      if ((x1 < 0 && x2 < 0) || (x1 > width && x2 > width)) continue;
      const yt1 = series.priceToCoordinate(a.top);
      const yt2 = series.priceToCoordinate(b.top);
      const yb1 = series.priceToCoordinate(a.bottom);
      const yb2 = series.priceToCoordinate(b.bottom);
      if (yt1 == null || yt2 == null || yb1 == null || yb2 == null) continue;

      if (a.color === b.color) {
        fillQuad(ctx, x1, x2, yt1, yt2, yb1, yb2, a.color);
      } else {
        const xm = (x1 + x2) / 2;
        fillQuad(ctx, x1, xm, yt1, yt2, yb1, yb2, a.color);
        fillQuad(ctx, xm, x2, yt1, yt2, yb1, yb2, b.color);
      }
    }
  };

  const drawChannelLines = (ctx: CanvasRenderingContext2D, pts: BandPoint[]) => {
    if (!chart || !series || pts.length < 2) return;
    const ts = chart.timeScale();
    ctx.strokeStyle = pts[0].lineColor;
    ctx.lineWidth = 1;
    for (const edge of ['top', 'bottom'] as const) {
      ctx.beginPath();
      let started = false;
      for (const p of pts) {
        const x = ts.timeToCoordinate(p.time);
        const y = series.priceToCoordinate(edge === 'top' ? p.top : p.bottom);
        if (x == null || y == null) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
  };

  return {
    setData(band1: BandPoint[], band2: BandPoint[]) {
      b1 = band1;
      b2 = band2;
    },
    attached(param: any) {
      series = param.series;
      chart = param.chart;
    },
    paneViews() {
      return [{
        zOrder: (): 'bottom' => 'bottom',
        renderer() {
          return {
            draw(target: any) {
              target.useMediaCoordinateSpace((scope: any) => {
                drawBand(scope.context, b2, scope.mediaSize.width);
                drawBand(scope.context, b1, scope.mediaSize.width);
                drawChannelLines(scope.context, b2);
                drawChannelLines(scope.context, b1);
              });
            }
          };
        }
      }];
    }
  };
}

export const StockChart: React.FC<ChartProps> = ({ data, smma, band1, band2, fibLevels }) => {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const chartRef = React.useRef<any>(null);
  const seriesRef = React.useRef<any>(null);
  const smmaRef = React.useRef<any>(null);
  const bandPrimitiveRef = React.useRef<any>(null);
  const fibLinesRef = React.useRef<any[]>([]);

  React.useEffect(() => {
    if (!containerRef.current) return;

    import('lightweight-charts').then((charts) => {
      const { createChart, ColorType } = charts;

      if (chartRef.current) {
        chartRef.current.remove();
      }

      const container = containerRef.current;
      if (!container) return;

      const chart = createChart(container, {
        layout: {
          background: { type: ColorType.Solid, color: '#ffffff' },
          textColor: '#666'
        },
        grid: {
          vertLines: { color: '#e5e5e5' },
          horzLines: { color: '#e5e5e5' }
        },
        width: container.clientWidth,
        height: container.clientHeight || 420,
        timeScale: {
          borderColor: '#e5e5e5',
          timeVisible: true,
          secondsVisible: false,
          barSpacing: 10,
          rightOffset: 5
        },
        rightPriceScale: {
          borderColor: '#e5e5e5'
        }
      });

      chartRef.current = chart;

      const candleSeries = chart.addCandlestickSeries({
        upColor: '#059669',
        downColor: '#dc2626',
        borderUpColor: '#059669',
        borderDownColor: '#dc2626',
        wickUpColor: '#059669',
        wickDownColor: '#dc2626'
      });
      seriesRef.current = candleSeries;

      const bandPrimitive = createBandPrimitive();
      candleSeries.attachPrimitive(bandPrimitive);
      bandPrimitiveRef.current = bandPrimitive;

      const smmaLine = chart.addLineSeries({
        color: SMMA_COLOR,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false
      });
      smmaRef.current = smmaLine;

      if (data.length > 0) {
        bandPrimitive.setData(band1, band2);
        candleSeries.setData(data);
        smmaLine.setData(smma);
        setFibLevels(candleSeries, fibLevels, fibLinesRef);
        chart.timeScale().scrollToRealTime();
      }

      const handleResize = () => {
        if (containerRef.current && chartRef.current) {
          chartRef.current.applyOptions({
            width: containerRef.current.clientWidth,
            height: containerRef.current.clientHeight || 420
          });
        }
      };

      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
        chart.remove();
      };
    });
  }, []);

  React.useEffect(() => {
    if (seriesRef.current && data.length > 0) {
      bandPrimitiveRef.current?.setData(band1, band2);
      seriesRef.current.setData(data);
      smmaRef.current?.setData(smma);
      setFibLevels(seriesRef.current, fibLevels, fibLinesRef);
      chartRef.current?.timeScale().scrollToRealTime();
    }
  }, [data, smma, band1, band2, fibLevels]);

  return <div ref={containerRef} className="chart-wrapper" />;
};

export default StockChart;
