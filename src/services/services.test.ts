import { describe, expect, it } from 'vitest';
import { pairQuote } from './binance';
import { parseCsv } from './csv';
import { demoCandles } from './demo';
import { stockRefreshMs } from './market-data';
import { DEFAULT_SETTINGS, makeBackup, parseBackup } from './storage';
import { splitLive } from './timeframes';
import { parseTwelve, toTwelveSymbol } from './twelvedata';

describe('CSV', () => {
  it('Investing.com: ordine inverso, giorno/mese, volumi K/M', () => {
    const r = parseCsv('"Date","Price","Open","High","Low","Vol.","Change %"\n"30/12/2026","1,132.61","1,133.04","1,133.42","1,132.53","55.12K","-0.03%"\n"29/12/2026","1,132.65","1,132.85","1,132.88","1,132.28","1.5M","0.23%"');
    expect(r.candles[1]).toEqual({ time: Date.UTC(2026, 11, 30) / 1000, open: 1133.04, high: 1133.42, low: 1132.53, close: 1132.61, volume: 55120 });
    expect(r.candles[0].volume).toBe(1.5e6);
    expect(r.tfSeconds).toBe(86400);
  });
  it('formato italiano con punto e virgola', () => {
    const r = parseCsv('Data;Apertura;Massimo;Minimo;Ultimo\n13.01.2026;1.200,50;1.210,00;1.190,00;1.205,25\n14.01.2026;1.205,25;1.220,00;1.200,00;1.215,00');
    expect(r.candles[0]).toMatchObject({ open: 1200.5, close: 1205.25, volume: null });
  });
  it('mese/giorno quando il secondo numero supera 12', () => {
    expect(parseCsv('Date,Open,High,Low,Close\n01/13/2026,1,2,1,2\n01/14/2026,2,3,2,3').candles[0].time).toBe(Date.UTC(2026, 0, 13) / 1000);
  });
  it('corregge estremi incoerenti e lo segnala', () => {
    const r = parseCsv('Date,Open,High,Low,Close\n2026-01-13,10,11,9,8\n2026-01-14,8,9,7,8');
    expect(r.candles[0].low).toBe(8);
    expect(r.warnings[0]).toContain('1 candele');
  });
  it('errore chiaro se mancano colonne', () => {
    expect(() => parseCsv('Date,Close\n2026-01-01,1')).toThrow(/apertura, massimo, minimo/);
  });
});

describe('fonti', () => {
  it('Twelve Data: ordina, converte e accetta volumi assenti', () => {
    const c = parseTwelve({ status: 'ok', values: [
      { datetime: '2026-12-30 15:30:00', open: '2', high: '3', low: '1', close: '2' },
      { datetime: '2026-12-29', open: '1', high: '2', low: '1', close: '2', volume: '5' }] });
    expect(c.map((x) => x.volume)).toEqual([5, null]);
    expect(c[1].time).toBe(Date.UTC(2026, 11, 30, 15, 30) / 1000);
    expect(() => parseTwelve({ status: 'error', code: 401, message: 'x' })).toThrow(/API key non valida/);
    expect(toTwelveSymbol('XAUUSD')).toBe('XAU/USD');
    expect(toTwelveSymbol('NVDA')).toBe('NVDA');
  });
  it('valuta delle coppie Binance', () => {
    expect([pairQuote('BTCUSDT'), pairQuote('BTCEUR'), pairQuote('ETHBTC'), pairQuote('USDT')]).toEqual(['USD', 'EUR', null, null]);
  });
  it('separa la candela in formazione', () => {
    const c = [0, 60, 120].map((time) => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 }));
    expect(splitLive(c, 60, 150e3).live?.time).toBe(120);
    expect(splitLive(c, 60, 180e3).live).toBeNull();
  });
  it('demo: stabile nel tempo e senza salti', () => {
    const a = demoCandles('QQQ', 86400, Date.UTC(2026, 11, 30));
    const b = demoCandles('QQQ', 86400, Date.UTC(2026, 11, 31));
    expect(b.at(-2)).toEqual(a.at(-1));
    expect(Math.max(...b.map((c) => c.high))).toBeLessThan(400);
  });
});

it('aggiornamento automatico: mai oltre 800 richieste al giorno', () => {
  expect(stockRefreshMs(4)).toBe(15 * 60e3);
  for (const n of [1, 5, 8, 20, 60]) expect((n * 86400e3) / stockRefreshMs(n)).toBeLessThanOrEqual(700);
});

it('il backup non contiene la API key', () => {
  const text = JSON.stringify(makeBackup({ ...DEFAULT_SETTINGS, twelveDataKey: 'SEGRETA' }, [], []));
  expect(text).not.toContain('SEGRETA');
  expect(parseBackup(text).app).toBe('trading-lab');
  expect(() => parseBackup('{}')).toThrow();
});
