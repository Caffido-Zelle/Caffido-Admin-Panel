/** One report as plain data. The screen, the A4 PDF and the Excel file are all drawn from this, so they always agree. */
export type Kind = 'text' | 'money' | 'count' | 'share';
export interface Column { label: string; kind?: Kind; /** Share of the width; 1 is normal. */ wide?: number }
export type Value = string | number | null;
export interface Row { cells: Value[]; /** total: bold with a line above; head: a group title; sub: indented. */ style?: 'total' | 'head' | 'sub' | 'grand' }
export interface Section { title?: string; columns: Column[]; rows: Row[]; note?: string; empty?: string }
export interface Report { title: string; period: string; facts?: [string, string][]; figures?: { label: string; value: number; kind?: Kind }[]; sections: Section[]; note?: string }

/** 1,234.00; negatives in brackets, as accountants write them; nothing for zero lines stays "0.00". */
export const money = (paisa: number) => {
  const t = (Math.abs(paisa) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return paisa < 0 ? `(${t})` : t;
};
export const show = (v: Value, kind: Kind = 'text') => (v === null ? '' : typeof v === 'number' ? (kind === 'money' ? money(v) : v.toLocaleString('en-US')) : v);
export const fileName = (r: { title: string; period: string }) => `Caffido ${r.title} ${r.period}`.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim();
