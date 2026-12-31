import type { Currency } from './types';

export function fmt(v: number, digits?: number): string {
  const a = Math.abs(v);
  const d = digits ?? (a >= 10 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 4 : 8);
  return v.toLocaleString('it-IT', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
}
export const money = (v: number, c: Currency) => `${fmt(v, 2)} ${c === 'EUR' ? '€' : '$'}`;
export const pct = (v: number, sign = false) => `${sign && v > 0 ? '+' : ''}${fmt(v, 2)}%`;
export const qty = (v: number) => v.toLocaleString('it-IT', { maximumFractionDigits: 6 });

/** Le candele giornaliere si mostrano in UTC, quelle intraday nell'ora locale. */
export function when(sec: number, tfSeconds: number): string {
  return tfSeconds >= 86400
    ? new Date(sec * 1000).toLocaleDateString('it-IT', { timeZone: 'UTC' })
    : new Date(sec * 1000).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Ora dell'ultimo scaricamento; con la data se non e' di oggi. */
export function updatedAt(ms: number): string {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })} ${time}`;
}

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
