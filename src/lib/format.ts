export const rs = (paisa: number) => {
  const whole = paisa % 100 === 0;
  return `Rs. ${(paisa / 100).toLocaleString('en-PK', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
};
/** Rupee text (as typed by staff) to whole paisa. Returns null if it is not a valid amount. */
export const toPaisa = (rupees: string): number | null => {
  const t = rupees.trim().replace(/,/g, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
};
export const toRupeeText = (paisa: number) => String(paisa / 100);
export const when = (iso: string) =>
  new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
export const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
};
export const statusLabel = (s: string) => (s === 'dinein' ? 'Dine-in' : s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()));
