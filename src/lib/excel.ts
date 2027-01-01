import writeXlsxFile, { type Cell, type Row as XRow } from 'write-excel-file/universal-single-thread';
import type { DocumentInfo } from './money';
import { fileName, type Report, type Section } from './report-model';

/** A plain Excel file: one sheet per table, real numbers in rupees, so it can be sorted, summed and edited. */
const sheetName = (t: string, used: Set<string>) => {
  const base = t.replace(/[[\]*?:/\\']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Report';
  let n = base;
  for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base} ${i}`;
  used.add(n.toLowerCase());
  return n;
};

const rowsOf = (r: Report, s: Section, info: DocumentInfo): XRow[] => {
  const top: XRow[] = [[{ value: `${info.brandName} · ${info.branchName}`, fontWeight: 'bold' }], [{ value: r.title === s.title || !s.title ? r.title : `${r.title} · ${s.title}`, fontWeight: 'bold', fontSize: 14 }], [{ value: `${r.period} · amounts in rupees` }], []];
  const head: XRow = s.columns.map((c): Cell => ({ value: c.label, fontWeight: 'bold', backgroundColor: '#F0E8DC', align: c.kind && c.kind !== 'text' ? 'right' : 'left' }));
  const body = s.rows.map((row): XRow => row.cells.map((v, i): Cell => {
    const strong = row.style && row.style !== 'sub' ? { fontWeight: 'bold' as const } : {};
    if (v === null) return null;
    if (typeof v === 'number') return s.columns[i]?.kind === 'money' ? { value: v / 100, type: Number, format: '#,##0.00', ...strong } : { value: v, type: Number, format: '#,##0', ...strong };
    return { value: row.style === 'sub' && i === 0 ? `   ${v}` : v, type: String, ...strong };
  }));
  return [...top, head, ...body];
};

export const saveExcel = async (r: Report, info: DocumentInfo) => {
  const used = new Set<string>();
  const figures: Section[] = r.figures?.length || r.facts?.length ? [{ title: 'Summary', columns: [{ label: 'Figure', wide: 2 }, { label: 'Value', kind: 'money' }], rows: [] }] : [];
  const sheets = r.sections.map((s) => ({ sheet: sheetName(s.title ?? r.title, used), data: rowsOf(r, s, info), columns: s.columns.map((c, i) => ({ width: Math.round(Math.max(13, Math.min(45, Math.max(c.label.length, ...s.rows.slice(0, 300).map((x) => String(x.cells[i] ?? '').length)) + 3))) })) }));
  if (figures.length) {
    const data: XRow[] = [[{ value: `${info.brandName} · ${info.branchName}`, fontWeight: 'bold' }], [{ value: r.title, fontWeight: 'bold', fontSize: 14 }], [{ value: `${r.period} · amounts in rupees` }], []];
    for (const [k, v] of r.facts ?? []) data.push([k, v]);
    for (const f of r.figures ?? []) data.push([f.label, { value: f.kind === 'count' ? f.value : f.value / 100, type: Number, format: f.kind === 'count' ? '#,##0' : '#,##0.00' }]);
    sheets.unshift({ sheet: sheetName('Summary', used), data, columns: [{ width: 34 }, { width: 24 }] });
  }
  const blob = await writeXlsxFile(sheets).toBlob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${fileName(r)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
};
