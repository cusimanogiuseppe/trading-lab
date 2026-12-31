import {
  CandlestickSeries, createChart, HistogramSeries, LineSeries, LineStyle,
  type AutoscaleInfo, type IChartApi, type IPriceLine, type ISeriesApi, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import type { Indicators, Series } from '../engine/indicators';
import type { Dataset, TradePlan } from '../types';

const EMA_STYLE = [
  { key: 'ema20', label: 'EMA20', color: '#8cbde0' },
  { key: 'ema50', label: 'EMA50', color: '#d9b36c' },
  { key: 'ema200', label: 'EMA200', color: '#b79be0' },
] as const;

export function PriceChart({ data, ind, plan }: { data: Dataset; ind: Indicators; plan: TradePlan | null }) {
  const box = useRef<HTMLDivElement>(null);
  const refs = useRef<{ chart: IChartApi; candles: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'>; emas: ISeriesApi<'Line'>[]; lines: IPriceLine[]; fitted: boolean } | null>(null);

  useEffect(() => {
    const chart = createChart(box.current!, {
      autoSize: true,
      layout: { background: { color: '#1b2125' }, textColor: '#9aa7ac' },
      grid: { vertLines: { color: '#252d32' }, horzLines: { color: '#252d32' } },
      rightPriceScale: { borderColor: '#323b41' },
      timeScale: { borderColor: '#323b41', timeVisible: data.tfSeconds < 86400 },
      localization: { locale: 'it-IT' },
      // Su telefono lo scorrimento verticale deve muovere la pagina, non il grafico.
      handleScroll: { vertTouchDrag: false },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: '#45c2a1', downColor: '#f08a72', wickUpColor: '#45c2a1', wickDownColor: '#f08a72', borderVisible: false,
    });
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false,
    });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });
    const emas = EMA_STYLE.map((e) =>
      chart.addSeries(LineSeries, { color: e.color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }));
    refs.current = { chart, candles, volume, emas, lines: [], fitted: false };
    return () => { chart.remove(); refs.current = null; };
  }, [data.tfSeconds]);

  useEffect(() => {
    const r = refs.current;
    if (!r) return;
    const t = (s: number) => s as UTCTimestamp;
    const all = data.live ? [...data.candles, data.live] : data.candles;
    const p = data.lastPrice;
    const precision = p >= 10 ? 2 : p >= 1 ? 3 : p >= 0.01 ? 5 : 8;
    r.candles.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } });
    r.candles.setData(all.map((c) => ({ time: t(c.time), open: c.open, high: c.high, low: c.low, close: c.close })));
    r.volume.setData(all.flatMap((c) => c.volume === null ? [] : [{ time: t(c.time) as Time, value: c.volume, color: c.close >= c.open ? '#45c2a14d' : '#f08a724d' }]));
    EMA_STYLE.forEach((e, i) => {
      const s: Series = ind[e.key];
      r.emas[i].setData(data.candles.flatMap((c, j) => s[j] === null ? [] : [{ time: t(c.time) as Time, value: s[j]! }]));
    });
    if (!r.fitted) {
      r.chart.timeScale().setVisibleLogicalRange({ from: all.length - Math.min(120, box.current!.clientWidth / 6), to: all.length + 4 });
      r.fitted = true;
    }
  }, [data, ind]);

  useEffect(() => {
    const r = refs.current;
    if (!r) return;
    // La scala verticale comprende sempre anche stop e target.
    r.candles.applyOptions({
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const res = original();
        if (!res?.priceRange || !plan) return res;
        const levels = [plan.entry, plan.stop, plan.tp1, plan.tp2];
        return { ...res, priceRange: { minValue: Math.min(res.priceRange.minValue, ...levels), maxValue: Math.max(res.priceRange.maxValue, ...levels) } };
      },
    });
    r.lines.forEach((l) => r.candles.removePriceLine(l));
    r.lines = !plan ? [] : [
      { price: plan.entry, title: 'Ingresso', color: '#e6ebec' }, { price: plan.stop, title: 'SL', color: '#f08a72' },
      { price: plan.tp1, title: 'TP1', color: '#45c2a1' }, { price: plan.tp2, title: 'TP2', color: '#45c2a1' },
    ].map((l) => r.candles.createPriceLine({ ...l, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true }));
  }, [plan, data.tfSeconds]);

  return (
    <div>
      <div ref={box} className="h-80 w-full sm:h-96" role="img" aria-label="Grafico a candele con medie mobili e livelli del setup" />
      <ul className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        {EMA_STYLE.map((e) => (
          <li key={e.key} className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: e.color }} />{e.label}</li>
        ))}
      </ul>
    </div>
  );
}
