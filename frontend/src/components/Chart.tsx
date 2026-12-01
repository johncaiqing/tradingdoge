import React from 'react';
import type { UTCTimestamp, LineWidth } from 'lightweight-charts';

export interface LineData {
  time: UTCTimestamp;
  value: number;
  color?: string;
}

export interface BandData {
  time: UTCTimestamp;
  value: number;
  topColor: string;
  bottomColor: string;
  lineColor: string;
}

interface ChartProps {
  data: Array<{
    time: UTCTimestamp;
    open: number;
    high: number;
    low: number;
    close: number;
  }>;
  ma20: LineData[];
  ma60: LineData[];
  ma120: LineData[];
  ema20: LineData[];
  ema60: LineData[];
  ema120: LineData[];
  smma: LineData[];
  bandUpper: BandData[];
  bandLower: BandData[];
}

const LINE_CONFIGS: { key: keyof Omit<ChartProps, 'data' | 'bandUpper' | 'bandLower'>; color: string; lineWidth: LineWidth }[] = [
  { key: 'ma20', color: '#ffd700', lineWidth: 2 },
  { key: 'ma60', color: '#00bfff', lineWidth: 2 },
  { key: 'ma120', color: '#ff8c00', lineWidth: 2 },
  { key: 'ema20', color: '#ff69b4', lineWidth: 2 },
  { key: 'ema60', color: '#9370db', lineWidth: 2 },
  { key: 'ema120', color: '#32cd32', lineWidth: 2 },
  { key: 'smma', color: '#f5f5f5', lineWidth: 2 }
];

export const StockChart: React.FC<ChartProps> = ({ data, ma20, ma60, ma120, ema20, ema60, ema120, smma, bandUpper, bandLower }) => {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const chartRef = React.useRef<any>(null);
  const seriesRef = React.useRef<any>(null);
  const lineRefs = React.useRef<Record<string, any>>({});
  const bandUpperRef = React.useRef<any>(null);
  const bandLowerRef = React.useRef<any>(null);

  const lineData = { ma20, ma60, ma120, ema20, ema60, ema120, smma };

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
          background: { type: ColorType.Solid, color: '#242424' },
          textColor: '#888'
        },
        grid: {
          vertLines: { color: '#333' },
          horzLines: { color: '#333' }
        },
        width: container.clientWidth,
        height: container.clientHeight || 420,
        timeScale: {
          borderColor: '#333',
          timeVisible: true,
          secondsVisible: false
        },
        rightPriceScale: {
          borderColor: '#333'
        }
      });

      chartRef.current = chart;

      // 趋势带：上轨填充色带，下轨用背景色擦除，最终只在上轨/下轨之间显示色带
      const bandUpperSeries = chart.addAreaSeries({
        topColor: 'rgba(0, 255, 136, 0.16)',
        bottomColor: 'rgba(0, 255, 136, 0.16)',
        lineColor: 'transparent',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
      });
      bandUpperRef.current = bandUpperSeries;

      const bandLowerSeries = chart.addAreaSeries({
        topColor: '#242424',
        bottomColor: '#242424',
        lineColor: 'transparent',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
      });
      bandLowerRef.current = bandLowerSeries;

      const candleSeries = chart.addCandlestickSeries({
        upColor: '#00ff88',
        downColor: '#ff4444',
        borderUpColor: '#00ff88',
        borderDownColor: '#ff4444',
        wickUpColor: '#00ff88',
        wickDownColor: '#ff4444'
      });

      seriesRef.current = candleSeries;

      for (const { key, color, lineWidth } of LINE_CONFIGS) {
        const line = chart.addLineSeries({
          color,
          lineWidth,
          priceLineVisible: false,
          lastValueVisible: false
        });
        lineRefs.current[key] = line;
      }

      if (data.length > 0) {
        bandUpperSeries.setData(bandUpper);
        bandLowerSeries.setData(bandLower);
        candleSeries.setData(data);
        for (const { key } of LINE_CONFIGS) {
          lineRefs.current[key]?.setData(lineData[key]);
        }
        chart.timeScale().fitContent();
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
      bandUpperRef.current?.setData(bandUpper);
      bandLowerRef.current?.setData(bandLower);
      seriesRef.current.setData(data);
      for (const { key } of LINE_CONFIGS) {
        lineRefs.current[key]?.setData(lineData[key]);
      }
      chartRef.current?.timeScale().fitContent();
    }
  }, [data, ma20, ma60, ma120, ema20, ema60, ema120, smma, bandUpper, bandLower]);

  return <div ref={containerRef} className="chart-wrapper" />;
};

export default StockChart;
