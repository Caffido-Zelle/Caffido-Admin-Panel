import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Button, ErrorNote } from '@/components/ui';
import { API_URL } from '@/lib/api';
import type { DocumentInfo } from '@/lib/money';
import { type Report, show } from '@/lib/report-model';

/** PDF, print and Excel. The libraries load only when one is used. */
export function ReportButtons({ report, info }: { report: Report; info: DocumentInfo | undefined }) {
  const go = useMutation({
    mutationFn: async (as: 'pdf' | 'print' | 'excel') => {
      if (!info) return;
      if (as === 'excel') return (await import('@/lib/excel')).saveExcel(report, info);
      const d = await import('@/lib/documents');
      if (as === 'pdf') return d.savePdf(report, info);
      d.printPdf(await d.reportPdf(report, info));
    },
  });
  const busy = (k: string) => go.isPending && go.variables === k;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button tone="ghost" disabled={!info} busy={busy('print')} onClick={() => go.mutate('print')}><Printer size={15} /> Print</Button>
        <Button tone="ghost" disabled={!info} busy={busy('excel')} onClick={() => go.mutate('excel')}><FileSpreadsheet size={15} /> Excel</Button>
        <Button disabled={!info} busy={busy('pdf')} onClick={() => go.mutate('pdf')}><FileText size={15} /> PDF (A4)</Button>
      </div>
      <ErrorNote error={go.error} />
    </div>
  );
}

const align = (k?: string) => (k && k !== 'text' ? 'text-right tabular-nums whitespace-nowrap' : 'text-left');

/** The report on screen, laid out like the paper it prints on. */
export function ReportView({ report: r, info }: { report: Report; info: DocumentInfo | undefined }) {
  return (
    <article className="card mx-auto w-full max-w-[980px] p-5 sm:p-10">
      <header className="mb-7 flex items-start gap-4 border-b border-line pb-5">
        {info?.documents.showLogo !== false && (info?.logoUrl ? <img src={`${API_URL}${info.logoUrl}`} alt="" className="h-14 w-auto" /> : <Logo className="h-12 w-auto text-acc" />)}
        <div className="text-xs leading-relaxed text-mute"><b className="block text-base text-ink">{info?.brandName}</b>{info?.branchName}{info?.branchAddress && <span className="block">{info.branchAddress}</span>}{info?.documents.reportHeader && <span className="block whitespace-pre-line">{info.documents.reportHeader}</span>}</div>
      </header>
      <h2 className="serif text-center text-2xl">{r.title}</h2>
      <p className="mt-1 text-center text-sm text-mute">{r.period}</p>
      {r.facts && r.facts.length > 0 && <dl className="mx-auto mt-5 grid max-w-2xl gap-x-8 gap-y-1 text-sm sm:grid-cols-2">{r.facts.map(([k, v]) => <div key={k} className="flex gap-3"><dt className="w-24 shrink-0 text-mute">{k}</dt><dd>{v}</dd></div>)}</dl>}
      {r.figures && <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">{r.figures.map((f) => <div key={f.label} className="rounded-2xl bg-sunk p-4 text-center"><p className="text-xs text-mute">{f.label}</p><p className={`serif mt-1 text-xl ${f.value < 0 ? 'text-bad' : ''}`}>{show(f.value, f.kind ?? 'money')}</p></div>)}</div>}
      {r.sections.map((s, k) => (
        <section key={k} className="mt-8">
          {s.title && <h3 className="mb-1 text-sm font-bold">{s.title}</h3>}
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr>{s.columns.map((c, i) => <th key={i} className={`border-y border-line px-2 py-2 text-xs font-semibold text-mute ${align(c.kind)}`}>{c.label}</th>)}</tr></thead>
              <tbody>
                {s.rows.map((row, j) => (
                  <tr key={j} className={`${row.style && row.style !== 'sub' ? 'font-bold' : ''} ${row.style === 'total' ? 'border-t border-ink/60' : row.style === 'grand' ? 'border-b-4 border-t border-double border-ink/60' : 'hover:bg-sunk/60'}`}>
                    {row.cells.map((v, i) => <td key={i} className={`px-2 py-1.5 align-top ${align(s.columns[i]?.kind)} ${row.style === 'sub' && i === 0 ? '!pl-7' : ''} ${typeof v === 'number' && v < 0 ? 'text-bad' : ''}`}>{show(v, s.columns[i]?.kind)}</td>)}
                  </tr>
                ))}
                {s.rows.length === 0 && <tr><td colSpan={s.columns.length} className="px-2 py-4 text-sm italic text-mute">{s.empty ?? 'Nothing in this period.'}</td></tr>}
              </tbody>
            </table>
          </div>
          {s.note && <p className="mt-2 text-xs text-mute">{s.note}</p>}
        </section>
      ))}
      <footer className="mt-10 border-t border-line pt-3 text-center text-xs text-mute">{info?.documents.reportFooter && <p className="mb-1 whitespace-pre-line">{info.documents.reportFooter}</p>}Amounts in Pakistani rupees. Brackets mean minus.</footer>
    </article>
  );
}
