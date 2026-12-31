import type { Candle } from '../types';

export interface CsvResult { candles: Candle[]; tfSeconds: number; warnings: string[] }

const COLS = {
  time: ['date', 'data', 'time', 'datetime', 'timestamp', 'open time', 'data e ora'],
  open: ['open', 'apertura', 'o'],
  high: ['high', 'massimo', 'max', 'max.', 'h'],
  low: ['low', 'minimo', 'min', 'min.', 'l'],
  close: ['close', 'chiusura', 'price', 'ultimo', 'prezzo', 'c'],
  volume: ['volume', 'vol.', 'vol', 'v'],
};

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === sep && !quoted) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** Decide il separatore decimale sull'intera colonna: 1.234,56 oppure 1,234.56. */
function numberParser(samples: string[]) {
  const both = samples.find((s) => s.includes(',') && s.includes('.'));
  const comma = both ? both.lastIndexOf(',') > both.lastIndexOf('.') : samples.some((s) => s.includes(','));
  return (s: string): number => {
    const m = /^(-?[\d.,\s]+)([KMB])?$/i.exec(s.replace(/[€$]/g, '').trim());
    if (!m) return NaN;
    const raw = m[1].replace(/\s/g, '');
    const v = Number(comma ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, ''));
    const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] ?? '').toUpperCase()] ?? 1;
    return v * mult;
  };
}

/** Riconosce il formato guardando tutte le date; in caso di ambiguita' usa giorno/mese. */
function dateParser(samples: string[], warnings: string[]): (s: string) => number {
  if (samples.every((s) => /^\d{10}$/.test(s))) return Number;
  if (samples.every((s) => /^\d{13}$/.test(s))) return (s) => Math.floor(Number(s) / 1000);
  if (samples.every((s) => /^\d{4}-\d{2}-\d{2}/.test(s))) {
    return (s) => {
      const iso = s.length === 10 ? `${s}T00:00:00Z` : s.replace(' ', 'T');
      return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`) / 1000;
    };
  }
  const re = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/;
  const parts = samples.map((s) => re.exec(s));
  if (parts.some((p) => !p)) throw new Error('Formato delle date non riconosciuto. Esempi validi: 2026-12-31, 31/12/2026.');
  const monthFirst = parts.some((p) => Number(p![2]) > 12);
  const dayFirst = parts.some((p) => Number(p![1]) > 12);
  if (monthFirst && dayFirst) throw new Error('Il file mescola date giorno/mese e mese/giorno.');
  if (!monthFirst && !dayFirst) warnings.push('Date ambigue: interpretate come giorno/mese/anno.');
  return (s) => {
    const p = re.exec(s)!;
    const [d, m] = monthFirst ? [p[2], p[1]] : [p[1], p[2]];
    return Date.UTC(Number(p[3]), Number(m) - 1, Number(d), Number(p[4] ?? 0), Number(p[5] ?? 0)) / 1000;
  };
}

export function parseCsv(text: string): CsvResult {
  const warnings: string[] = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('Il file è vuoto o contiene solo l’intestazione.');
  const sep = [';', '\t', ','].reduce((a, b) => (lines[0].split(b).length > lines[0].split(a).length ? b : a));
  const header = splitLine(lines[0], sep).map((h) => h.toLowerCase());
  const col = (names: string[]) => header.findIndex((h) => names.includes(h));
  const ix = {
    time: col(COLS.time), open: col(COLS.open), high: col(COLS.high),
    low: col(COLS.low), close: col(COLS.close), volume: col(COLS.volume),
  };
  const missing = (['time', 'open', 'high', 'low', 'close'] as const).filter((k) => ix[k] < 0);
  if (missing.length) {
    const it = { time: 'data', open: 'apertura', high: 'massimo', low: 'minimo', close: 'chiusura' };
    throw new Error(`Colonne mancanti: ${missing.map((k) => it[k]).join(', ')}. Intestazione letta: ${header.join(', ')}.`);
  }
  const rows = lines.slice(1).map((l) => splitLine(l, sep)).filter((r) => r[ix.time]);
  const toTime = dateParser(rows.map((r) => r[ix.time]), warnings);
  const toPrice = numberParser(rows.flatMap((r) => [r[ix.open], r[ix.high], r[ix.low], r[ix.close]].map((v) => v ?? '')));
  const vols = ix.volume >= 0 ? rows.map((r) => r[ix.volume] ?? '') : [];
  const toVolume = numberParser(vols);

  const byTime = new Map<number, Candle>();
  let bad = 0;
  let fixed = 0;
  for (const r of rows) {
    const time = toTime(r[ix.time]);
    const [open, high, low, close] = [ix.open, ix.high, ix.low, ix.close].map((k) => toPrice(r[k] ?? ''));
    if (![time, open, high, low, close].every(Number.isFinite) || Math.min(open, high, low, close) <= 0) { bad++; continue; }
    const hi = Math.max(open, high, low, close);
    const lo = Math.min(open, high, low, close);
    if (hi !== high || lo !== low) fixed++;
    const v = ix.volume >= 0 ? toVolume(r[ix.volume] ?? '') : NaN;
    byTime.set(time, { time, open, high: hi, low: lo, close, volume: Number.isFinite(v) ? v : null });
  }
  const candles = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (candles.length < 2) throw new Error('Nessuna candela valida nel file.');
  if (bad) warnings.push(`${bad} righe non valide ignorate.`);
  if (fixed) warnings.push(`${fixed} candele con apertura o chiusura fuori da minimo/massimo: estremi corretti.`);
  const gaps = candles.slice(1).map((c, i) => c.time - candles[i].time).sort((a, b) => a - b);
  return { candles, tfSeconds: gaps[Math.floor(gaps.length / 2)], warnings };
}
