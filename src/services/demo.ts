import type { Candle } from '../types';

/**
 * Serie INVENTATA, sempre uguale per lo stesso simbolo. Parte volutamente da 100,
 * cosi' non puo' essere scambiata per la quotazione reale dello strumento.
 */
export function demoCandles(symbol: string, tfSeconds: number, now = Date.now()): Candle[] {
  let seed = 2166136261;
  for (const ch of `${symbol}|${tfSeconds}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const end = Math.floor(now / 1000);
  const vol = 0.012 * Math.sqrt(tfSeconds / 86400);
  const out: Candle[] = [];
  let price = 100;
  let drift = 0.1;
  for (let time = Date.UTC(2023, 0, 1) / 1000; time + tfSeconds <= end; time += tfSeconds) {
    if (rnd() < 1 / 60) drift = (rnd() - 0.5) * 0.5;
    // Il richiamo verso 100 evita derive assurde sulle serie lunghe.
    const pull = -0.01 * Math.log(price / 100);
    const open = price;
    const close = open * Math.exp(vol * (drift + normal()) + pull);
    const wick = () => Math.abs(normal()) * vol * 0.5;
    out.push({
      time, open, close,
      high: Math.max(open, close) * (1 + wick()),
      low: Math.min(open, close) * (1 - wick()),
      volume: Math.round(1000 * (0.5 + rnd() + Math.abs(close / open - 1) / vol)),
    });
    price = close;
  }
  return out.slice(-1000);
}
