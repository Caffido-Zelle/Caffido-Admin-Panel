import createClient, { type Middleware } from 'openapi-fetch';
import type { components, paths } from './api-types';

/** The API's address comes from the env file (VITE_API_URL), e.g. https://api.caffido.pk. */
export const API_URL = import.meta.env.VITE_API_URL.replace(/\/+$/, '');

/**
 * Client for api.caffido.pk. The session is an httpOnly, SameSite=Strict cookie the browser handles; JavaScript never sees it.
 * The CSRF token is kept in memory only (never in storage) and sent on every change.
 */
let csrf: string | null = null;
let onSignedOut: () => void = () => {};
export const setCsrf = (t: string | null) => {
  csrf = t;
};
export const onUnauthenticated = (fn: () => void) => {
  onSignedOut = fn;
};

const security: Middleware = {
  onRequest({ request }) {
    if (request.method !== 'GET' && csrf) request.headers.set('X-CSRF-Token', csrf);
    return request;
  },
  onResponse({ response, request }) {
    if (response.status === 401 && !new URL(request.url).pathname.startsWith('/v1/auth/staff/')) onSignedOut();
    return response;
  },
};

// credentials: 'include' sends the session cookie to api.caffido.pk. It is same-site with admin.caffido.pk, so the
// SameSite=Strict cookie still flows, and the API's CORS allows only our own sites.
export const api = createClient<paths>({ baseUrl: `${API_URL}/v1`, credentials: 'include' });
api.use(security);

export type Schemas = components['schemas'];
type Ok<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends { responses: infer R }
  ? R extends { 200: { content: { 'application/json': infer T } } }
    ? T
    : R extends { 201: { content: { 'application/json': infer T } } }
      ? T
      : never
  : never;
export type Me = Ok<'/auth/staff/me', 'get'>;
export type Branch = Ok<'/branches', 'get'>[number];
export type AdminMenu = Ok<'/admin/menu', 'get'>;
export type StaffOrder = Ok<'/branches/{id}/orders', 'get'>[number];
export type Staff = Ok<'/admin/staff', 'get'>[number];
export type Audit = Ok<'/admin/audit', 'get'>[number];
export type Today = Ok<'/admin/branches/{branchId}/today', 'get'>;
export type Integrations = Ok<'/integrations', 'get'>;
export type PublicMenu = Ok<'/menu', 'get'>;
export type PosOrder = Ok<'/pos/orders', 'post'>;
export type PosCustomer = Ok<'/pos/customers/search', 'post'>[number];
export type Floor = Ok<'/branches/{id}/floor', 'get'>;
export type FloorTable = Floor['tables'][number];
export type Booking = Floor['reservations'][number];
export type Dispatch = Ok<'/branches/{id}/dispatch', 'get'>;
export type DispatchOrder = Dispatch['waiting'][number];
export type Rider = Dispatch['riders'][number];
export type CustomerList = Ok<'/admin/customers', 'get'>;
export type CustomerRow = CustomerList['customers'][number];
export type CustomerDetail = Ok<'/admin/customers/{key}', 'get'>;
export type Stock = Ok<'/branches/{id}/inventory', 'get'>;
export type StockItem = Stock['ingredients'][number];
export type Movements = Ok<'/branches/{id}/inventory/movements', 'get'>;
export type Supplier = Ok<'/admin/suppliers', 'get'>[number];
export type PurchaseOrder = Ok<'/branches/{id}/purchase-orders', 'get'>[number];
export type Recipe = Ok<'/admin/recipes', 'get'>[number];
export type Marketing = Ok<'/admin/marketing', 'get'>;
export type Rewards = Ok<'/admin/rewards', 'get'>;
export type RewardsConfig = Rewards['config'];
export type Voucher = RewardsConfig['shop'][number]['voucher'];
export type Emails = Ok<'/admin/emails', 'get'>;
export type Notifications = Ok<'/admin/notifications', 'get'>;
export type PopupItem = Ok<'/admin/popups', 'get'>[number];
export type AppPopup = Ok<'/admin/app-popup', 'get'>;
export type EmailItem = Emails['templates'][number];
export type Coupon = Marketing['coupons'][number];
export type Campaign = Marketing['campaigns'][number];
export type Analytics = Ok<'/admin/analytics', 'get'>;
export type SitePageItem = Ok<'/admin/site/pages', 'get'>[number];
export type SitePageDetail = Ok<'/admin/site/pages/{id}', 'get'>;
export type SitePage = SitePageDetail['draft'];
export type SiteBlock = SitePage['blocks'][number];
export type SiteNavDetail = Ok<'/admin/site/navigation', 'get'>;
export type SiteNav = SiteNavDetail['draft'];
export type SiteLink = SiteNav['header'][number];

export interface ApiError {
  error: { code: string; message: string; requestId?: string; fields?: { path: string; message: string }[] };
}
export class ApiFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: { path: string; message: string }[],
  ) {
    super(message);
  }
}
/** Unwraps an openapi-fetch result: returns data or throws a readable ApiFailure. */
export const ok = <T>(r: { data?: T; error?: unknown; response: Response }): T => {
  if (r.error !== undefined || !r.response.ok) {
    const e = (r.error as ApiError | undefined)?.error;
    throw new ApiFailure(e?.code ?? `http_${r.response.status}`, e?.fields?.[0]?.message ?? e?.message ?? 'Something went wrong.', e?.fields);
  }
  return r.data as T;
};
export const idem = () => crypto.randomUUID();

/** Uploads a product photo as raw bytes (JPEG, PNG or WebP). The server re-encodes it; the CSRF token is added by the middleware. */
export const uploadProductImage = async (productId: string, file: File) =>
  ok(
    await api.PUT('/admin/products/{id}/image', {
      params: { path: { id: productId } },
      body: file as unknown as string,
      bodySerializer: (b: unknown) => b as BodyInit,
      headers: { 'Content-Type': file.type },
    }),
  );
/** Uploads a deal photo, the same way as a product photo. */
export const uploadDealImage = async (id: string, file: File) =>
  ok(
    await api.PUT('/admin/deals/{id}/image', {
      params: { path: { id } },
      body: file as unknown as string,
      bodySerializer: (b: unknown) => b as BodyInit,
      headers: { 'Content-Type': file.type },
    }),
  );
export const removeDealImage = async (id: string) => ok(await api.DELETE('/admin/deals/{id}/image', { params: { path: { id } } }));
/** Category and till pictures, the same way. */
export const uploadCategoryImage = async (id: string, file: File) =>
  ok(await api.PUT('/admin/categories/{id}/image', { params: { path: { id } }, body: file as unknown as string, bodySerializer: (b: unknown) => b as BodyInit, headers: { 'Content-Type': file.type } }));
export const uploadPopupImage = async (id: string, file: File) =>
  ok(await api.PUT('/admin/popups/{id}/image', { params: { path: { id } }, body: file as unknown as string, bodySerializer: (b: unknown) => b as BodyInit, headers: { 'Content-Type': file.type } }));
export const removePopupImage = async (id: string) => ok(await api.DELETE('/admin/popups/{id}/image', { params: { path: { id } } }));
export const uploadAppPopupImage = async (file: File) =>
  ok(await api.PUT('/admin/app-popup/image', { body: file as unknown as string, bodySerializer: (b: unknown) => b as BodyInit, headers: { 'Content-Type': file.type } }));
export const removeAppPopupImage = async () => ok(await api.DELETE('/admin/app-popup/image'));
export const removeCategoryImage = async (id: string) => ok(await api.DELETE('/admin/categories/{id}/image', { params: { path: { id } } }));
export const uploadCounterImage = async (file: File) =>
  ok(await api.PUT('/admin/settings/counter-image', { body: file as unknown as string, bodySerializer: (b: unknown) => b as BodyInit, headers: { 'Content-Type': file.type } }));
export type SettingsData = Ok<'/admin/settings', 'get'>;
/** Logo on A4 reports and invoices. */
export const uploadLogo = async (file: File) =>
  ok(await api.PUT('/admin/settings/logo', { body: file as unknown as string, bodySerializer: (b: unknown) => b as BodyInit, headers: { 'Content-Type': file.type } }));
export const removeLogo = async () => ok(await api.DELETE('/admin/settings/logo'));
export const removeCounterImage = async () => ok(await api.DELETE('/admin/settings/counter-image'));
/** Uploads a picture for a website page; returns its key (media:…) to put in the page. */
export const uploadSiteImage = async (file: File) =>
  ok(
    await api.PUT('/admin/site/images', {
      body: file as unknown as string,
      bodySerializer: (b: unknown) => b as BodyInit,
      headers: { 'Content-Type': file.type },
    }),
  );
/** Address of an uploaded picture (media:<id>), served by the API. */
export const mediaUrl = (key: string | null) => (key?.startsWith('media:') ? `${API_URL}/v1/media/${key.slice(6)}.webp` : null);
export const removeProductImage = async (productId: string) => ok(await api.DELETE('/admin/products/{id}/image', { params: { path: { id: productId } } }));
