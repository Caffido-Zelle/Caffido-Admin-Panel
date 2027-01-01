import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import { LOGO_PATHS, LOGO_VIEWBOX } from '@/components/logo-paths';
import { API_URL, type StaffOrder } from './api';
import { type DocumentInfo, fullTime, niceTime, paymentName, placeName } from './money';
import { fileName, money, type Report, show } from './report-model';

/** A4 documents: reports and invoices, with the café's header and footer on every page. Made in the browser; nothing is uploaded. */
const MARGIN = 15;
const W = 210;
const INK: [number, number, number] = [50, 29, 21];
const MUTE: [number, number, number] = [120, 105, 95];
const LINE: [number, number, number] = [214, 202, 188];
const TINT: [number, number, number] = [247, 241, 232];

/** The built-in PDF font knows Latin letters only; anything else becomes the closest plain character. */
const plain = (s: string) =>
  s.replace(/[\u2212\u2010-\u2012]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u00A0|\u202F/g, ' ').replace(/\u2026/g, '...').replace(/\u2192/g, '->').replace(/[^\u0000-\u00FF\u2013\u2014\u2022]/g, '?'); // eslint-disable-line no-control-regex

interface Logo { data: string; ratio: number }
const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, x: c.getContext('2d')! };
};
/** The uploaded logo, or the Caffido one drawn from its outline. */
const loadLogo = async (url: string | null): Promise<Logo> => {
  if (url) {
    try {
      // The page shows the same picture without asking for cross-origin use, so the browser's saved copy can't be read here.
      const r = await fetch(`${API_URL}${url}`, { cache: 'no-store' });
      if (r.ok) {
        const bmp = await createImageBitmap(await r.blob());
        const scale = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
        const { c, x } = canvasOf(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
        x.drawImage(bmp, 0, 0, c.width, c.height);
        return { data: c.toDataURL('image/png'), ratio: c.width / c.height };
      }
    } catch { /* fall back to our own logo */ }
  }
  const [x0, y0, w, h] = LOGO_VIEWBOX.split(/\s+/).map(Number) as [number, number, number, number];
  const scale = 700 / w;
  const { c, x } = canvasOf(700, Math.round(h * scale));
  x.scale(scale, scale);
  x.translate(-x0, -y0);
  x.fillStyle = `rgb(${INK.join(',')})`;
  for (const d of LOGO_PATHS) x.fill(new Path2D(d), 'evenodd');
  return { data: c.toDataURL('image/png'), ratio: w / h };
};

/** Business details at the top of the first page. Returns where the content starts. */
const letterhead = async (doc: jsPDF, info: DocumentInfo, header: string, wide: number) => {
  let left = MARGIN;
  if (info.documents.showLogo) {
    const logo = await loadLogo(info.logoUrl);
    const h = Math.min(17, 46 / logo.ratio);
    doc.addImage(logo.data, 'PNG', MARGIN, 11, h * logo.ratio, h);
    left = MARGIN + h * logo.ratio + 6;
  }
  doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...INK);
  doc.text(plain(info.brandName), left, 15.5);
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...MUTE);
  const lines = [info.branchName, info.branchAddress, [info.supportPhone, info.supportEmail].filter(Boolean).join('  |  '), [info.ntn && `NTN ${info.ntn}`, info.srbNumber && `SRB ${info.srbNumber}`].filter(Boolean).join('  |  '), ...header.split('\n')].filter((l) => l.trim());
  let y = 20;
  for (const l of lines) for (const part of doc.splitTextToSize(plain(l), wide - MARGIN - left) as string[]) {
    doc.text(part, left, y);
    y += 3.9;
  }
  y = Math.max(y, 31);
  doc.setDrawColor(...LINE).setLineWidth(0.3).line(MARGIN, y, wide - MARGIN, y);
  return y + 8;
};

/** The footer, and page numbers once the number of pages is known. */
const footers = (doc: jsPDF, footer: string, left: string) => {
  const pages = doc.getNumberOfPages();
  const [w, h] = [doc.internal.pageSize.getWidth(), doc.internal.pageSize.getHeight()];
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE).setLineWidth(0.2).line(MARGIN, h - 15, w - MARGIN, h - 15);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...MUTE);
    if (footer.trim()) doc.text((doc.splitTextToSize(plain(footer), w - 2 * MARGIN) as string[]).slice(0, 2), w / 2, h - 11.2, { align: 'center' });
    doc.text(plain(left), MARGIN, h - 5);
    doc.text(`Page ${p} of ${pages}`, w - MARGIN, h - 5, { align: 'right' });
  }
};

export const reportPdf = async (r: Report, info: DocumentInfo): Promise<jsPDF> => {
  // Wide tables turn the page; the paper stays A4.
  const landscape = Math.max(...r.sections.map((s) => s.columns.reduce((n, c) => n + (c.wide ?? 1), 0))) > 9;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: landscape ? 'landscape' : 'portrait', compress: true });
  const w = doc.internal.pageSize.getWidth();
  doc.setProperties({ title: plain(`${r.title} ${r.period}`), author: plain(info.brandName) });
  let y = await letterhead(doc, info, info.documents.reportHeader, w);
  doc.setFont('helvetica', 'bold').setFontSize(15).setTextColor(...INK).text(plain(r.title), w / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(...MUTE).text(plain(r.period), w / 2, y + 5.5, { align: 'center' });
  y += 11;
  if (r.facts?.length) {
    autoTable(doc, { startY: y, margin: { left: MARGIN, right: MARGIN, bottom: 20 }, theme: 'plain', body: pairs(r.facts.map(([k, v]) => [plain(k), plain(v)])), styles: { fontSize: 8.5, cellPadding: 1, textColor: INK }, columnStyles: { 0: { textColor: MUTE, cellWidth: 32 }, 2: { textColor: MUTE, cellWidth: 32 } } });
    y = endOf(doc) + 4;
  }
  if (r.figures?.length) {
    autoTable(doc, { startY: y, margin: { left: MARGIN, right: MARGIN, bottom: 20 }, theme: 'plain', head: [r.figures.map((f) => plain(f.label))], body: [r.figures.map((f) => show(f.value, f.kind ?? 'money'))], styles: { halign: 'center', fillColor: TINT, textColor: INK }, headStyles: { fontSize: 7.5, textColor: MUTE, fontStyle: 'normal', cellPadding: { top: 2.5, bottom: 0.5 } }, bodyStyles: { fontSize: 11, fontStyle: 'bold', cellPadding: { top: 0.5, bottom: 3 } } });
    y = endOf(doc) + 6;
  }
  for (const s of r.sections) {
    const h = doc.internal.pageSize.getHeight();
    if (y > h - 45) { doc.addPage(); y = 18; }
    if (s.title) {
      doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(...INK).text(plain(s.title), MARGIN, y);
      y += 2.5;
    }
    const units = s.columns.reduce((n, c) => n + (c.wide ?? 1), 0);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN, top: 16, bottom: 20 },
      theme: 'plain',
      head: [s.columns.map((c) => ({ content: plain(c.label), styles: { halign: c.kind && c.kind !== 'text' ? ('right' as const) : ('left' as const) } }))],
      body: s.rows.length
        ? s.rows.map((row): RowInput => row.cells.map((v, i) => {
            const strong = row.style === 'total' || row.style === 'grand' || row.style === 'head';
            return { content: plain(show(v, s.columns[i]?.kind)), styles: { halign: s.columns[i]?.kind && s.columns[i].kind !== 'text' ? 'right' : 'left', fontStyle: strong ? 'bold' : 'normal', ...(row.style === 'sub' && i === 0 ? { cellPadding: { left: 6, right: 1.5, top: 1.3, bottom: 1.3 } } : {}), ...(row.style === 'total' || row.style === 'grand' ? { lineWidth: { top: 0.25, bottom: row.style === 'grand' ? 0.5 : 0 }, lineColor: INK } : {}) } };
          }))
        : [[{ content: plain(s.empty ?? 'Nothing in this period.'), colSpan: s.columns.length, styles: { textColor: MUTE, fontStyle: 'italic' } }]],
      styles: { fontSize: 8.5, cellPadding: { left: 1.5, right: 1.5, top: 1.3, bottom: 1.3 }, textColor: INK, overflow: 'linebreak' },
      headStyles: { fontStyle: 'bold', fontSize: 8, textColor: MUTE, lineWidth: { bottom: 0.3, top: 0.3 }, lineColor: LINE },
      columnStyles: Object.fromEntries(s.columns.map((c, i) => [i, { cellWidth: ((w - 2 * MARGIN) * (c.wide ?? 1)) / units }])),
      rowPageBreak: 'avoid',
    });
    y = endOf(doc) + (s.note ? 4 : 8);
    if (s.note) {
      doc.setFont('helvetica', 'italic').setFontSize(7.5).setTextColor(...MUTE);
      const t = doc.splitTextToSize(plain(s.note), w - 2 * MARGIN) as string[];
      doc.text(t, MARGIN, y);
      y += t.length * 3.4 + 5;
    }
  }
  if (r.note) doc.setFont('helvetica', 'italic').setFontSize(7.5).setTextColor(...MUTE).text(doc.splitTextToSize(plain(r.note), w - 2 * MARGIN) as string[], MARGIN, Math.min(y, doc.internal.pageSize.getHeight() - 20));
  footers(doc, info.documents.reportFooter, `Amounts in Pakistani rupees. Printed ${niceTime(new Date().toISOString())}`);
  return doc;
};
const endOf = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
const pairs = (l: [string, string][]) => Array.from({ length: Math.ceil(l.length / 2) }, (_, i) => [...l[2 * i]!, ...(l[2 * i + 1] ?? ['', ''])]);

/** Saves the PDF, or opens the print window with the same pages. */
export const savePdf = async (r: Report, info: DocumentInfo) => { (await reportPdf(r, info)).save(`${fileName(r)}.pdf`); };
export const printPdf = (doc: jsPDF) => {
  const url = URL.createObjectURL(doc.output('blob'));
  if (!window.open(url, '_blank')) { doc.save('Caffido.pdf'); URL.revokeObjectURL(url); return; }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

/** An A4 invoice for one order. */
export const invoicePdf = async (o: StaffOrder, info: DocumentInfo): Promise<jsPDF> => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `Invoice ${o.number}`, author: plain(info.brandName) });
  let y = await letterhead(doc, info, info.documents.invoiceHeader, W);
  doc.setFont('helvetica', 'bold').setFontSize(19).setTextColor(...INK).text('INVOICE', MARGIN, y + 3);
  const facts: [string, string][] = [['Invoice no.', o.number], ['Date', fullTime(o.createdAt)], ['Order', placeName(o.channel, o.method)], ...(o.sourceRef ? [['Foodpanda no.', o.sourceRef] as [string, string]] : []), ['Payment', o.status === 'cancelled' ? 'Cancelled' : o.due > 0 ? 'Not paid' : o.paymentStatus === 'paid' ? `Paid${o.paidBy.length ? ` (${o.paidBy.map(paymentName).join(', ')})` : ''}` : o.paymentStatus.replace(/_/g, ' ')]];
  doc.setFontSize(9);
  facts.forEach(([k, v], i) => {
    doc.setFont('helvetica', 'normal').setTextColor(...MUTE).text(k, W - MARGIN - 62, y + i * 4.8);
    doc.setFont('helvetica', 'bold').setTextColor(...INK).text(plain(v), W - MARGIN, y + i * 4.8, { align: 'right' });
  });
  if (o.customer?.name || o.customer?.phone) {
    doc.setFont('helvetica', 'normal').setTextColor(...MUTE).text('Bill to', MARGIN, y + 11);
    doc.setFont('helvetica', 'bold').setTextColor(...INK).text(plain(o.customer.name ?? 'Customer'), MARGIN, y + 15.5);
    doc.setFont('helvetica', 'normal').text(doc.splitTextToSize(plain([o.customer.phone, o.customer.address].filter(Boolean).join('\n')), 90) as string[], MARGIN, y + 20);
  }
  y += 34;
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN, top: 16, bottom: 22 },
    theme: 'plain',
    head: [['#', 'Item', { content: 'Qty', styles: { halign: 'right' } }, { content: 'Price', styles: { halign: 'right' } }, { content: 'Amount', styles: { halign: 'right' } }]],
    body: o.items.map((i, n) => [String(n + 1), plain(i.name) + (i.options.length ? `\n${plain(i.options.join(', '))}` : ''), String(i.quantity), money(i.unitPrice), money(i.lineTotal)]),
    styles: { fontSize: 9, cellPadding: { left: 2, right: 2, top: 2, bottom: 2 }, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.15 } },
    headStyles: { fillColor: INK, textColor: [255, 255, 255], fontSize: 8.5 },
    columnStyles: { 0: { cellWidth: 10 }, 2: { cellWidth: 16, halign: 'right' }, 3: { cellWidth: 30, halign: 'right' }, 4: { cellWidth: 34, halign: 'right' } },
    rowPageBreak: 'avoid',
  });
  const totals: [string, number][] = [['Subtotal', o.subtotal], ...(o.discount > 0 ? [['Discount', -o.discount] as [string, number]] : []), ['Sales tax', o.tax], ...(o.deliveryFee > 0 ? [['Delivery', o.deliveryFee] as [string, number]] : []), ['Total (PKR)', o.total], ...(o.due > 0 ? [['Amount due', o.due] as [string, number]] : [])];
  autoTable(doc, {
    startY: endOf(doc) + 4,
    margin: { left: W - MARGIN - 80, right: MARGIN, bottom: 22 },
    theme: 'plain',
    pageBreak: 'avoid',
    body: totals.map(([k, v]) => { const big = k.startsWith('Total'); return [{ content: k, styles: { fontStyle: big ? 'bold' : 'normal' } }, { content: money(v), styles: { halign: 'right', fontStyle: big || k === 'Amount due' ? 'bold' : 'normal' } }].map((c) => ({ ...c, styles: { ...c.styles, ...(big ? { fillColor: TINT, fontSize: 11 } : {}) } })) as RowInput; }),
    styles: { fontSize: 9, cellPadding: 1.8, textColor: INK },
  });
  footers(doc, info.documents.invoiceFooter, o.number);
  return doc;
};
export const saveInvoice = async (o: StaffOrder, info: DocumentInfo) => { (await invoicePdf(o, info)).save(`Invoice ${o.number}.pdf`); };
