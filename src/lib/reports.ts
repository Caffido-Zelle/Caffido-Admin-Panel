import { statusLabel } from './format';
import { addDays, channelName, type Finance, niceDay, niceTime, paymentName, placeName, type Shift, type Statement } from './money';
import type { Column, Report, Row, Section, Value } from './report-model';

/** Turns the figures from the API into the reports people read. No arithmetic that isn't a plain total happens here. */
const M = (label: string, wide = 1): Column => ({ label, kind: 'money', wide });
const N = (label: string, wide = 0.8): Column => ({ label, kind: 'count', wide });
const S = (label: string, wide = 0.7): Column => ({ label, kind: 'share', wide });
const T = (label: string, wide = 1.4): Column => ({ label, wide });
const sum = <X,>(l: readonly X[], f: (x: X) => number) => l.reduce((n, x) => n + f(x), 0);
const pct = (part: number, all: number) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : '–');
const total = (cells: Value[]): Row => ({ cells, style: 'total' });
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const range = (f: { from: string; to: string }) => (f.from === f.to ? niceDay(f.from) : `${niceDay(f.from)} to ${niceDay(f.to)}`);
const periodName = (k: string, g: Finance['group']) => (g === 'month' ? niceDay(k) : g === 'week' ? `${niceDay(k, false)} – ${niceDay(addDays(k, 6), false)}` : `${new Date(`${k}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${niceDay(k, false)}`);

// ---------------------------------------------------------------- pieces

const salesLines = (f: Finance): Section => {
  const t = f.totals;
  return {
    title: 'Sales',
    columns: [T('', 3), M('Amount')],
    rows: [
      { cells: ['Items sold (before discounts)', t.gross] }, { cells: ['Discounts', -t.discounts] }, total(['Net sales', t.net]),
      { cells: ['Delivery charges', t.delivery] }, { cells: ['Sales tax collected', t.tax] }, total(['Charged to customers', t.total]),
      { cells: ['Refunds on these sales', -t.refunds] }, { cells: ['Not paid yet', -t.unpaidAmount] },
    ],
  };
};
const payments = (f: { payments: Finance['payments'] }): Section => ({
  title: 'Money received',
  columns: [T('Method', 2), N('Payments'), M('Received'), M('Refunded'), M('Net')],
  rows: [...f.payments.map((p) => ({ cells: [paymentName(p.method), p.count, p.amount, p.refunds, p.amount - p.refunds] })), total(['Total', sum(f.payments, (p) => p.count), sum(f.payments, (p) => p.amount), sum(f.payments, (p) => p.refunds), sum(f.payments, (p) => p.amount - p.refunds)])],
});
const sources = (f: Finance): Section => ({
  title: 'Sales by source',
  columns: [T('Where', 1.9), N('Orders'), M('Items'), M('Discounts'), M('Net sales'), M('Tax'), M('Total'), S('Share', 0.7)],
  rows: [...[...new Set(f.sources.map((s) => s.channel))].flatMap((c) => {
    const l = f.sources.filter((s) => s.channel === c);
    const line = (name: string, x: typeof l, style?: Row['style']): Row => ({ cells: [name, sum(x, (s) => s.orders), sum(x, (s) => s.gross), sum(x, (s) => s.discounts), sum(x, (s) => s.net), sum(x, (s) => s.tax), sum(x, (s) => s.total), pct(sum(x, (s) => s.total), f.totals.total)], ...(style ? { style } : {}) });
    return [line(channelName(c), l, 'head'), ...l.map((s) => line(placeName(s.channel, s.method).split(' · ')[1]!, [s], 'sub'))];
  }), total(['Total', f.totals.orders, f.totals.gross, f.totals.discounts, f.totals.net, f.totals.tax, f.totals.total, ''])],
});
const accounts = (f: Finance): Section => ({
  title: 'Accounts',
  columns: [T('Account', 1.7), M('Opening'), M('Sales in'), M('Refunds'), M('Expenses'), M('Moved in'), M('Moved out'), M('Closing')],
  rows: [...f.accounts.map((a) => ({ cells: [a.name, a.opening, a.sales, -a.refunds, -a.expenses, a.movedIn, -a.movedOut, a.closing] })), total(['Total', sum(f.accounts, (a) => a.opening), sum(f.accounts, (a) => a.sales), -sum(f.accounts, (a) => a.refunds), -sum(f.accounts, (a) => a.expenses), sum(f.accounts, (a) => a.movedIn), -sum(f.accounts, (a) => a.movedOut), sum(f.accounts, (a) => a.closing)])],
});
const expenseGroups = (f: Finance): Section => {
  const p = f.profit;
  const group = (name: string, l: { name: string; amount: number }[]): Row[] => (l.length ? [{ cells: [name, sum(l, (x) => x.amount), pct(sum(l, (x) => x.amount), p.expenses)], style: 'head' }, ...l.map((x): Row => ({ cells: [x.name, x.amount, pct(x.amount, p.expenses)], style: 'sub' }))] : []);
  return { title: 'Expenses by category', columns: [T('Category', 3), M('Amount'), S('Share', 0.7)], rows: [...group('Stock and packaging', p.costOfSales), ...group('Running costs', p.running), total(['Total', p.expenses, ''])], empty: 'No expenses in this period.' };
};
const shifts = (f: { drawers: Finance['drawers'] }): Section => ({
  title: 'Cash shifts',
  columns: [T('Shift', 1.2), T('Opened', 1.7), T('Closed', 1.7), M('Opening cash'), M('Expected'), M('Counted'), M('Over / (short)'), M('Taken out')],
  rows: [...f.drawers.map((d) => ({ cells: [[d.number, d.label].filter(Boolean).join(' '), `${niceTime(d.openedAt)}, ${d.openedBy}`, d.closedAt ? `${niceTime(d.closedAt)}, ${d.closedBy}` : 'Still open', d.openingCash, d.expected, d.counted, d.difference, d.removed] })), ...(f.drawers.length > 1 ? [total(['Total', '', '', null, null, null, sum(f.drawers, (d) => d.difference ?? 0), sum(f.drawers, (d) => d.removed)])] : [])],
  empty: 'No cash shift was opened.',
});
const refunds = (f: Finance): Section => ({
  title: 'Refunds',
  columns: [T('When', 1.3), T('Order', 0.9), T('Why', 2.2), T('Kind', 1.2), T('Paid from', 1.2), T('By', 1), M('Amount')],
  rows: f.refunds.length ? [...f.refunds.map((r) => ({ cells: [niceTime(r.at), r.number, r.reason, { goodwill: 'Refund', overpaid: 'Order changed', cancelled: 'Order cancelled' }[r.kind] ?? r.kind, r.account, r.by, r.amount] })), total(['Total', '', '', '', '', '', sum(f.refunds, (r) => r.amount)])] : [],
  empty: 'No refunds.',
});
const cancelled = (f: Finance): Section => ({
  title: 'Cancelled orders',
  columns: [T('When', 1.3), T('Order', 0.9), T('From', 0.9), T('Why', 2.2), T('By', 1), T('Approved by', 1.1), M('Order total'), M('Money kept')],
  rows: f.cancelled.length ? [...f.cancelled.map((c) => ({ cells: [niceTime(c.at), c.number, channelName(c.channel), c.reason ?? '', c.by ?? 'Customer', c.approvedBy ?? '', c.total, c.kept] })), total(['Total', f.cancelled.length, '', '', '', '', sum(f.cancelled, (c) => c.total), sum(f.cancelled, (c) => c.kept)])] : [],
  empty: 'No cancelled orders.',
  ...(f.cancelled.some((c) => c.kept > 0) ? { note: '“Money kept” was paid and not given back. Refund it from Orders → History.' } : {}),
});
const periods = (f: Finance): Section => ({
  title: f.group === 'day' ? 'Day by day' : f.group === 'week' ? 'Week by week' : 'Month by month',
  columns: [T(f.group === 'day' ? 'Day' : f.group === 'week' ? 'Week' : 'Month', 1.5), N('Orders'), M('Items'), M('Discounts'), M('Net sales'), M('Tax'), M('Total'), M('Expenses'), M('Profit')],
  rows: [...f.periods.map((p) => ({ cells: [periodName(p.key, f.group), p.orders, p.gross, p.discounts, p.net, p.tax, p.total, p.expenses, p.profit] })), total(['Total', f.totals.orders, f.totals.gross, f.totals.discounts, f.totals.net, f.totals.tax, f.totals.total, f.totals.expenses, sum(f.periods, (p) => p.profit)])],
  note: 'Profit here is net sales and delivery minus refunds and expenses, before cash differences.',
});
const unpaid = (f: Finance): Section => ({
  title: 'Orders not paid yet',
  columns: [T('When', 1.4), T('Order', 1), T('From', 2), T('Status', 1.4), M('Due')],
  rows: f.unpaid.length ? [...f.unpaid.map((u) => ({ cells: [niceTime(u.at), u.number, placeName(u.channel, u.method), statusLabel(u.status), u.due] })), total(['Total', f.unpaid.length, '', '', sum(f.unpaid, (u) => u.due)])] : [],
  empty: 'Every order is paid.',
});
const items = (f: Finance, max = Infinity): Section => ({
  title: max < Infinity ? 'Best sellers' : 'Items',
  columns: [T('Item', 2.4), T('Category', 1.6), N('Sold'), M('Sales'), S('Share', 0.7), M('Recipe cost'), M('Margin')],
  rows: [...f.items.slice(0, max).map((i) => ({ cells: [i.name, i.category, i.quantity, i.amount, pct(i.amount, f.totals.gross), i.recipeCost, i.recipeCost === null ? null : i.amount - i.recipeCost] })), ...(max === Infinity ? [total(['Total', '', f.totals.items, f.totals.gross, '', null, null])] : [])],
  ...(max === Infinity ? { note: 'Before discounts and tax. Recipe cost uses today’s ingredient prices and shows only for items with a recipe in Inventory.' } : {}),
});
const categories = (f: Finance): Section => ({
  title: 'Sales by category',
  columns: [T('Category', 3), N('Sold'), M('Sales'), S('Share', 0.7)],
  rows: [...f.categories.map((c) => ({ cells: [c.name, c.quantity, c.amount, pct(c.amount, f.totals.gross)] })), total(['Total', f.totals.items, f.totals.gross, ''])],
});
const discounts = (f: Finance): Section => ({
  title: 'Discounts',
  columns: [T('What', 2.6), T('Kind', 1.4), N('Orders'), M('Amount')],
  rows: f.discounts.length ? [...f.discounts.map((d) => ({ cells: [d.name, { staff: 'Given by staff', coupon: 'Coupon', reward: 'Reward' }[d.kind], d.orders, d.amount] })), total(['Total', '', '', f.totals.discounts])] : [],
  empty: 'No discounts.',
});
const expenseList = (f: Finance): Section => ({
  title: 'Every expense',
  columns: [T('Date', 1.1), T('No.', 0.8), T('Category', 1.7), T('Paid to', 1.5), T('Note', 2), T('From', 1.3), M('Amount')],
  rows: f.expenses.length ? [...f.expenses.map((e) => ({ cells: [niceDay(e.date), e.number, e.category, e.payee ?? '', e.note ?? '', e.account ?? 'Unpaid', e.amount] })), total(['Total', f.expenses.length, '', '', '', '', sum(f.expenses, (e) => e.amount)])] : [],
  empty: 'No expenses in this period.',
});

// ---------------------------------------------------------------- reports

const figures = (f: Finance) => [{ label: 'Orders', value: f.totals.orders, kind: 'count' as const }, { label: 'Net sales', value: f.totals.net }, { label: 'Expenses', value: f.totals.expenses }, { label: 'Net profit', value: f.totals.netProfit }];
const compared = (f: Finance): Section => {
  const [t, p] = [f.totals, f.previous];
  const line = (name: string, now: number, was: number): Row => ({ cells: [name, now, was, now - was, was !== 0 ? `${(((now - was) / Math.abs(was)) * 100).toFixed(1)}%` : '–'] });
  return { title: `Compared with ${range(p)}`, columns: [T('', 2), M('This period'), M('Before'), M('Change'), S('', 0.7)], rows: [line('Net sales', t.net, p.net), line('Charged to customers', t.total, p.total), line('Expenses', t.expenses, p.expenses), line('Net profit', t.netProfit, p.netProfit)] };
};

export type ReportKey = 'summary' | 'profit' | 'day' | 'periods' | 'sources' | 'items' | 'categories' | 'payments' | 'accounts' | 'shifts' | 'expenses' | 'tax' | 'discounts' | 'refunds' | 'unpaid' | 'hours' | 'staff' | 'foodpanda';
export const REPORTS: { group: string; list: { key: ReportKey; name: string; text: string }[] }[] = [
  { group: 'Business overview', list: [{ key: 'summary', name: 'Business summary', text: 'The whole café on a few pages' }, { key: 'profit', name: 'Profit and loss', text: 'Income, costs and what is left' }, { key: 'periods', name: 'Sales over time', text: 'By day, week or month' }, { key: 'day', name: 'Day report', text: 'Everything about the chosen days' }] },
  { group: 'Sales', list: [{ key: 'sources', name: 'Sales by source', text: 'Counter, website, app, Foodpanda' }, { key: 'items', name: 'Sales by item', text: 'Quantity, sales and margin' }, { key: 'categories', name: 'Sales by category', text: 'Which part of the menu sells' }, { key: 'hours', name: 'Busy hours', text: 'By hour and day of the week' }, { key: 'staff', name: 'Sales by person', text: 'Who took the orders' }, { key: 'discounts', name: 'Discounts', text: 'Staff, coupons and rewards' }, { key: 'refunds', name: 'Refunds and cancellations', text: 'With reasons and approvals' }] },
  { group: 'Money', list: [{ key: 'payments', name: 'Payments received', text: 'Cash, card, transfer, Foodpanda' }, { key: 'accounts', name: 'Account balances', text: 'Cash, banks and Foodpanda' }, { key: 'shifts', name: 'Cash shifts', text: 'Opening, closing and differences' }, { key: 'expenses', name: 'Expenses', text: 'By category and one by one' }, { key: 'unpaid', name: 'Unpaid orders', text: 'Money customers still owe' }, { key: 'foodpanda', name: 'Foodpanda', text: 'Sales, payouts and commission' }, { key: 'tax', name: 'Sales tax', text: 'Collected in the period' }] },
];

const profitLoss = (f: Finance): Section => {
  const p = f.profit;
  return {
    columns: [T('', 3.4), M('Amount'), S('% of income', 0.9)],
    rows: [
      { cells: ['Income', null, null], style: 'head' },
      { cells: ['Sales after discounts', p.sales, pct(p.sales, p.income)], style: 'sub' }, { cells: ['Delivery charges', p.delivery, pct(p.delivery, p.income)], style: 'sub' }, { cells: ['Refunds (without tax)', -p.refunds, pct(-p.refunds, p.income)], style: 'sub' },
      total(['Total income', p.income, '100.0%']),
      { cells: ['Cost of sales', null, null], style: 'head' }, ...p.costOfSales.map((c): Row => ({ cells: [c.name, c.amount, pct(c.amount, p.income)], style: 'sub' })),
      total(['Gross profit', p.grossProfit, pct(p.grossProfit, p.income)]),
      { cells: ['Running costs', null, null], style: 'head' }, ...p.running.map((c): Row => ({ cells: [c.name, c.amount, pct(c.amount, p.income)], style: 'sub' })),
      total(['Total running costs', sum(p.running, (c) => c.amount), pct(sum(p.running, (c) => c.amount), p.income)]),
      ...(p.cashDifference !== 0 ? [{ cells: ['Cash over / (short) at counts', p.cashDifference, ''] } as Row] : []),
      { cells: ['Net profit', p.netProfit, pct(p.netProfit, p.income)], style: 'grand' },
    ],
    note: 'Sales tax is collected for the government, so it isn’t income. Bills count on the date of the expense, paid or not. Stock counts when it is bought.',
  };
};

export const buildReport = (key: ReportKey, f: Finance): Report => {
  const name = REPORTS.flatMap((g) => g.list).find((r) => r.key === key)!.name;
  const at = { title: name, period: range(f) };
  switch (key) {
    case 'summary': return { ...at, figures: figures(f), sections: [salesLines(f), { ...profitLoss(f), title: 'Profit and loss' }, compared(f), sources(f), payments(f), accounts(f), expenseGroups(f), items(f, 10)] };
    case 'day': return dayReport(f);
    case 'profit': return { ...at, sections: [profitLoss(f)] };
    case 'periods': return { ...at, sections: [periods(f)] };
    case 'sources': return { ...at, sections: [sources(f)] };
    case 'items': return { ...at, sections: [items(f)] };
    case 'categories': return { ...at, sections: [categories(f)] };
    case 'payments': return { ...at, sections: [payments(f)] };
    case 'accounts': return { ...at, sections: [{ ...accounts(f), note: 'Foodpanda’s balance is what it still has to pay you.' }] };
    case 'shifts': return { ...at, sections: [shifts(f)] };
    case 'expenses': return { ...at, sections: [expenseGroups(f), expenseList(f)] };
    case 'discounts': return { ...at, sections: [discounts(f), { title: 'Given by staff', columns: [T('When', 1.3), T('Order', 0.9), T('Discount', 0.9), T('Reason', 2), T('By', 1.1), T('Approved by', 1.1), M('Amount')], rows: f.staffDiscounts.map((d) => ({ cells: [niceTime(d.at), d.number, d.rule, d.reason ?? '', d.by, d.approvedBy ?? 'Not needed', d.amount] })), empty: 'No staff discounts.' }] };
    case 'refunds': return { ...at, sections: [refunds(f), cancelled(f)] };
    case 'unpaid': return { ...at, sections: [unpaid(f)] };
    case 'hours': return { ...at, sections: [{ title: 'By hour', columns: [T('Hour', 2), N('Orders'), M('Total'), S('Share', 0.7)], rows: f.hours.map((h) => ({ cells: [`${hour(h.hour)} – ${hour((h.hour + 1) % 24)}`, h.orders, h.total, pct(h.total, f.totals.total)] })) }, { title: 'By day of the week', columns: [T('Day', 2), N('Orders'), M('Total'), S('Share', 0.7)], rows: f.weekdays.map((d) => ({ cells: [DAYS[d.weekday] ?? '', d.orders, d.total, pct(d.total, f.totals.total)] })) }] };
    case 'staff': return { ...at, sections: [{ columns: [T('Person', 2.5), N('Orders'), M('Total'), M('Average'), M('Discounts given')], rows: [...f.staff.map((s) => ({ cells: [s.name, s.orders, s.total, s.orders ? Math.round(s.total / s.orders) : 0, s.discounts] })), total(['Total', f.totals.orders, f.totals.total, f.totals.average, sum(f.staff, (s) => s.discounts)])], note: 'Website and app orders are placed by customers, so they have no person.' }] };
    case 'tax': return { ...at, sections: [{ columns: [T('Where', 2.5), M('Taxable sales'), M('Tax')], rows: [...[...new Set(f.sources.map((s) => s.channel))].map((c): Row => { const l = f.sources.filter((s) => s.channel === c); return { cells: [channelName(c), sum(l, (s) => s.net), sum(l, (s) => s.tax)] }; }), total(['Collected', f.totals.net, f.totals.tax]), { cells: ['Tax in refunds', null, -f.totals.refundedTax] }, { cells: ['Tax after refunds', null, f.totals.tax - f.totals.refundedTax], style: 'grand' }], note: 'Delivery charges are not taxed. This is a record of what was charged, not a tax return.' }] };
    case 'foodpanda': { const p = f.foodpanda; const l = f.sources.filter((s) => s.channel === 'foodpanda'); return { ...at, sections: [{ title: 'Sales', columns: [T('', 2), N('Orders'), M('Total')], rows: [...l.map((s) => ({ cells: [placeName(s.channel, s.method).split(' · ')[1]!, s.orders, s.total] })), total(['Total', p.orders, p.sales])] }, { title: 'Foodpanda account', columns: [T('', 3), M('Amount')], rows: [{ cells: ['Owed at the start', f.accounts.find((a) => a.kind === 'foodpanda')?.opening ?? 0] }, { cells: ['Sales in the period', f.accounts.find((a) => a.kind === 'foodpanda')?.sales ?? 0] }, { cells: ['Paid out to you', -p.paidOut] }, { cells: ['Commission and fees', -p.fees] }, { cells: ['Still owed by Foodpanda', p.balance], style: 'grand' }], note: 'Record each payout in Expenses & accounts → Move money, with the commission as its fee.' }] }; }
  }
};

export const dayReport = (f: Finance, closing?: { closedBy: string; closedAt: string; note: string | null }): Report => ({
  title: closing ? 'Day closing' : 'Day report',
  period: range(f),
  ...(closing ? { facts: [['Closed by', closing.closedBy], ['Closed at', niceTime(closing.closedAt)], ...(closing.note ? [['Note', closing.note] as [string, string]] : [])] } : {}),
  figures: figures(f),
  sections: [salesLines(f), payments(f), sources(f), shifts(f), expenseGroups(f), accounts(f), categories(f), discounts(f), refunds(f), cancelled(f), unpaid(f), items(f)],
});

export const shiftReport = (s: Shift): Report => {
  const x = s.session;
  const counts = (c: Record<string, number> | null) => (c ? Object.entries(c).filter(([, n]) => n > 0).sort((a, b) => Number(b[0]) - Number(a[0])) : []);
  const notes = (title: string, c: Record<string, number> | null): Section[] => (counts(c).length ? [{ title, columns: [T('Note or coin', 2), N('Count'), M('Amount')], rows: [...counts(c).map(([k, n]) => ({ cells: [`Rs. ${Number(k).toLocaleString('en-US')}`, n, Number(k) * 100 * n] })), total(['Total', '', sum(counts(c), ([k, n]) => Number(k) * 100 * n)])] }] : []);
  const lines = (title: string, l: Shift['moves']): Section[] => (l.length ? [{ title, columns: [T('When', 1.2), T('What', 3.5), T('By', 1), M('Amount')], rows: l.map((e) => ({ cells: [niceTime(e.at), e.text, e.by, e.amount] })) }] : []);
  return {
    title: 'Shift closing',
    period: `${x.number}${x.label ? ` ${x.label}` : ''}`,
    facts: [['Opened', `${niceTime(x.openedAt)}, ${x.openedBy}`], ['Closed', x.closedAt ? `${niceTime(x.closedAt)}, ${x.closedBy}` : 'Still open'], ...(x.openingNote ? [['Opening note', x.openingNote] as [string, string]] : []), ...(x.closingNote ? [['Closing note', x.closingNote] as [string, string]] : [])],
    figures: [{ label: 'Orders', value: s.sales.orders, kind: 'count' }, { label: 'Sales', value: s.sales.total }, { label: 'Counted cash', value: x.counted ?? 0 }, { label: 'Over / (short)', value: x.difference ?? 0 }],
    sections: [
      ...(s.cash ? [{ title: 'Cash in the drawer', columns: [T('', 3), M('Amount')], rows: [{ cells: ['Opening cash', s.cash.opening] }, { cells: ['Cash sales', s.cash.sales] }, { cells: ['Cash from riders', s.cash.deliveries] }, { cells: ['Cash put in', s.cash.moneyIn] }, { cells: ['Cash taken out', -s.cash.moneyOut] }, { cells: ['Expenses paid', -s.cash.expenses] }, { cells: ['Refunds paid', -s.cash.refunds] }, total(['Should be in the drawer', x.expected ?? s.cash.expected]), ...(x.counted !== null ? [{ cells: ['Counted', x.counted] }, { cells: ['Over / (short)', x.difference], style: 'grand' as const }, { cells: ['Taken out at closing', -x.removed] }, { cells: ['Left for the next shift', x.left] }] : [])] as Row[] }] : []),
      payments(s),
      { title: 'Sales in this shift', columns: [T('', 3), M('Amount')], rows: [{ cells: ['Items sold (before discounts)', s.sales.gross] }, { cells: ['Discounts', -s.sales.discounts] }, { cells: ['Sales tax', s.sales.tax] }, { cells: ['Delivery charges', s.sales.delivery] }, total(['Total', s.sales.total])] },
      { title: 'By source', columns: [T('Where', 3), N('Orders'), M('Total')], rows: s.sources.map((p) => ({ cells: [placeName(p.channel, p.method), p.orders, p.total] })) },
      ...lines('Expenses paid', s.expenses), ...lines('Cash put in and taken out', s.moves), ...lines('Refunds', s.refunds), ...notes('Opening count', s.counts.opening), ...notes('Closing count', s.counts.closing),
      { title: 'Items sold', columns: [T('Item', 3), N('Sold'), M('Sales')], rows: s.items.map((i) => ({ cells: [i.name, i.quantity, i.amount] })) },
    ],
  };
};

export const statementReport = (s: Statement): Report => ({
  title: 'Account statement',
  period: `${s.account.name}, ${range(s)}`,
  figures: [{ label: 'Opening balance', value: s.opening }, { label: 'Money in', value: s.moneyIn }, { label: 'Money out', value: s.moneyOut }, { label: 'Closing balance', value: s.closing }],
  sections: [{ columns: [T('When', 1.3), T('What', 3.6), T('Reference', 1.1), M('In'), M('Out'), M('Balance', 1.1)], rows: [{ cells: ['', 'Opening balance', '', null, null, s.opening], style: 'head' }, ...s.rows.map((r) => ({ cells: [niceTime(r.at), r.text, r.ref ?? '', r.in || null, r.out || null, r.balance] })), total(['', 'Closing balance', '', s.moneyIn, s.moneyOut, s.closing])], ...(s.cut ? { note: 'Too many lines for one statement. Choose a shorter period to see them all.' } : {}) }],
});
