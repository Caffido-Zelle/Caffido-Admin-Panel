import { api, API_URL, ok, type Schemas } from './api';

export type Accounts = Awaited<ReturnType<typeof loadAccounts>>;
export type Account = Accounts[number];
export const loadAccounts = async (branchId: string) => ok(await api.GET('/branches/{id}/accounts', { params: { path: { id: branchId } } }));
export const loadDrawer = async (branchId: string) => ok(await api.GET('/branches/{id}/drawer', { params: { path: { id: branchId } } }));
export const loadDocumentInfo = async (branchId: string) => ok(await api.GET('/branches/{id}/receipt-info', { params: { path: { id: branchId } } }));
export const loadFinance = async (branchId: string, from: string, to: string, group: Group) => ok(await api.GET('/reports/finance', { params: { query: { branchId, from, to, group } } }));
export const loadShift = async (id: string) => ok(await api.GET('/drawer/sessions/{id}', { params: { path: { id } } }));
export type Group = 'day' | 'week' | 'month';
export type Finance = Awaited<ReturnType<typeof loadFinance>>;
export type Shift = Awaited<ReturnType<typeof loadShift>>;
export type DocumentInfo = Awaited<ReturnType<typeof loadDocumentInfo>>;
export type Statement = Awaited<ReturnType<typeof loadStatement>>;
export const loadStatement = async (id: string, from: string, to: string) => ok(await api.GET('/accounts/{id}/statement', { params: { path: { id }, query: { from, to } } }));
export type { Schemas };

const CHANNEL: Record<string, string> = { pos: 'Counter', counter: 'Counter', web: 'Website', app: 'App', foodpanda: 'Foodpanda' };
export const channelName = (c: string) => CHANNEL[c] ?? c;
const METHOD: Record<string, string> = { dinein: 'Dine-in', pickup: 'Pickup', delivery: 'Delivery' };
/** "Counter · Takeaway", "App · Dine-in" */
export const placeName = (channel: string, method: string) => `${channelName(channel)} · ${(channel === 'pos' || channel === 'counter') && method === 'pickup' ? 'Takeaway' : (METHOD[method] ?? method)}`;
const PAYMENT: Record<string, string> = { cash: 'Cash', card_counter: 'Card', bank_transfer: 'Bank transfer', foodpanda: 'Foodpanda', safepay: 'Safepay', easypaisa: 'Easypaisa' };
export const paymentName = (m: string) => PAYMENT[m] ?? m;

/** Rupee text, up to ten million. Null when it isn't an amount. */
export const amountOf = (text: string): number | null => {
  const t = text.trim().replace(/[,\s]/g, '');
  return /^\d{1,8}(\.\d{1,2})?$/.test(t) && Number(t) <= 20_000_000 ? Math.round(Number(t) * 100) : null;
};

/** Today's date in Pakistan, and days around it (YYYY-MM-DD). */
export const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const niceDay = (d: string, year = true) => new Date(`${d.length === 7 ? `${d}-01` : d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...(d.length === 7 ? {} : { day: 'numeric' as const }), month: 'short', ...(year ? { year: 'numeric' as const } : {}) });
export const niceTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
/** 2027-01-01 16:30, which Excel sorts correctly. */
export const sortableTime = (iso: string) => new Date(Date.parse(iso) + 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
/** The same with the year, for invoices. */
export const fullTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });

/** Uploads a private photo (payment screenshot or bill). The server re-encodes it and keeps it out of public reach. */
export const uploadPrivate = async (branchId: string, purpose: 'payment' | 'expense', file: File) =>
  ok(await api.POST('/files', { params: { query: { branchId, purpose } }, body: file as unknown as string, bodySerializer: (b: unknown) => b as BodyInit, headers: { 'Content-Type': file.type } })).id;
const asDataUrl = (b: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result as string); r.onerror = () => fail(new Error('Couldn’t read the photo.')); r.readAsDataURL(b); });
/** A private photo, read with the signed-in session. */
export const privatePhoto = async (id: string) => {
  const r = await fetch(`${API_URL}/v1/files/${id}`, { credentials: 'include' });
  if (!r.ok) throw new Error('This photo can’t be opened.');
  return asDataUrl(await r.blob());
};
