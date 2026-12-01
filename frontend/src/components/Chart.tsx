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
  bandUpper2: BandData[];
  bandLower2: BandData[];
}

const LINE_CONFIGS: { key: keyof Omit<ChartProps, 'data' | 'bandUpper' | 'bandLower' | 'bandUpper2' | 'bandLower2'>; color: string; lineWidth: LineWidth }[] = [
  { key: 'ma20', color: '#0ea5e9', lineWidth: 2 },
  { key: 'ma60', color: '#8b5cf6', lineWidth: 2 },
  { key: 'ma120', color: '#f97316', lineWidth: 2 },
  { key: 'ema20', color: '#ec4899', lineWidth: 2 },
  { key: 'ema60', color: '#06b6d4', lineWidth: 2 },
  { key: 'ema120', color: '#84cc16', lineWidth: 2 },
  { key: 'smma', color: '#111827', lineWidth: 2 }
];

export const StockChart: React.FC<ChartProps> = ({ data, ma20, ma60, ma120, ema20, ema60, ema120, smma, bandUpper, bandLower, bandUpper2, bandLower2 }) => {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const chartRef = React.useRef<any>(null);
  const seriesRef = React.useRef<any>(null);
  const lineRefs = React.useRef<Record<string, any>>({});
  const bandUpperRef = React.useRef<any>(null);
  const bandLowerRef = React.useRef<any>(null);
  const bandUpper2Ref = React.useRef<any>(null);
  const bandLower2Ref = React.useRef<any>(null);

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

      // 趋势带：上轨填充色带，下轨用背景色擦除，最终只在上轨/下轨之间显示色带
      const bandUpperSeries = chart.addAreaSeries({
        topColor: 'rgba(5, 150, 105, 0.22)',
        bottomColor: 'rgba(5, 150, 105, 0.22)',
        lineColor: 'transparent',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
      });
      bandUpperRef.current = bandUpperSeries;

      const bandLowerSeries = chart.addAreaSeries({
        topColor: '#ffffff',
        bottomColor: '#ffffff',
        lineColor: 'transparent',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
      });
      bandLowerRef.current = bandLowerSeries;

      const bandUpper2Series = chart.addAreaSeries({
        topColor: 'rgba(33, 150, 243, 0.15)',
        bottomColor: 'rgba(33, 150, 243, 0.15)',
        lineColor: 'transparent',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
      });
      bandUpper2Ref.current = bandUpper2Series;

      const bandLower2Series = chart.addAreaSeries({
        topColor: '#ffffff',
        bottomColor: '#ffffff',
        lineColor: 'transparent',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false
      });
      bandLower2Ref.current = bandLower2Series;

      const candleSeries = chart.addCandlestickSeries({
        upColor: '#059669',
        downColor: '#dc2626',
        borderUpColor: '#059669',
        borderDownColor: '#dc2626',
        wickUpColor: '#059669',
        wickDownColor: '#dc2626'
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
        bandUpper2Series.setData(bandUpper2);
        bandLower2Series.setData(bandLower2);
        candleSeries.setData(data);
        for (const { key } of LINE_CONFIGS) {
          lineRefs.current[key]?.setData(lineData[key]);
        }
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
      bandUpperRef.current?.setData(bandUpper);
      bandLowerRef.current?.setData(bandLower);
      bandUpper2Ref.current?.setData(bandUpper2);
      bandLower2Ref.current?.setData(bandLower2);
      seriesRef.current.setData(data);
      for (const { key } of LINE_CONFIGS) {
        lineRefs.current[key]?.setData(lineData[key]);
      }
      chartRef.current?.timeScale().scrollToRealTime();
    }
  }, [data, ma20, ma60, ma120, ema20, ema60, ema120, smma, bandUpper, bandLower, bandUpper2, bandLower2]);

  return <div ref={containerRef} className="chart-wrapper" />;
};

export default StockChart;
