# Caffido admin panel (admin.caffido.pk)

Vite 8 · React 19 · TanStack Router and Query · Tailwind 4 · typed API client generated from the API's `openapi.json`.
Light and dark themes. Built as static files and served by Caddy; it has no server of its own. It talks to the API at api.caffido.pk.

## Run locally

```bash
pnpm install
pnpm gen:api          # regenerate src/lib/api-types.ts from ../caffido-api/openapi.json
pnpm dev              # http://localhost:5173, calling the API at VITE_API_URL from .env.development
pnpm build            # dist/ → copied to infra/static/admin on the server
```

### API address (env file)

| File | `VITE_API_URL` |
|---|---|
| `.env.production` (used by `pnpm build`) | `https://api.caffido.pk` |
| `.env.development` (used by `pnpm dev`) | `http://localhost:3000` |

The build fails if the address is missing, has a path, or (for production) isn't `https://`. The dashboard calls
`${VITE_API_URL}/v1/...` directly, and the Content-Security-Policy allows connections to that address only.

First sign-in uses the seed Super Admin. The panel then shows a QR code to set up an authenticator app
(Google Authenticator, Microsoft Authenticator, 1Password or any TOTP app).

## Pages

| Page | Who sees it | What it does |
|---|---|---|
| Today | `reports.read` | Orders, revenue, average order, best sellers, channels, and how many new cash orders need a call |
| Orders | `orders.read` | Live board (every 10 s): New → In the kitchen → Ready / on the way. One-tap next step. Customer name, phone and address only for roles allowed to see them |
| Counter (POS) | `orders.create.pos` | Caffido, Icy-Kream and deals; sizes, flavours and toppings; dine-in or takeaway; cash or card. Server-priced total, one `Idempotency-Key` per sale |
| Menu & deals | `menu.read` (edit: `menu.manage`) | Items (price, category, on/off), sold-out per branch, sizes, toppings and add-ons (prices, flat topping price), deals (price, time window, on/off), new items |
| Hours & services | `branches.ops.update` | Opening hours, pause online orders, pickup, delivery, reservations, prep and delivery times |
| Staff | `staff.read` (edit: `staff.manage`) | Up to 50 people, roles, branches, 2-step status, lockouts. One-time password shown once |
| Integrations | `integrations.manage` | Safepay, Easypaisa and SRB keys, test and live. Write-only: only the last 4 characters are ever shown |
| Audit log | `audit.read` | Every sign-in and change, with before and after values. Append-only |
| My account | everyone | Change password (ends every session) |

## Security

- **Sign-in:** password, then a 6-digit authenticator code (two-step is required for everyone). Sign-in is rate-limited
  and accounts lock after repeated failures (enforced by the API).
- **Session:** an `httpOnly`, `Secure`, `SameSite=Strict` cookie set by api.caffido.pk. JavaScript never sees it.
  admin.caffido.pk and api.caffido.pk are the same site, so the browser sends it (`credentials: 'include'`), and the
  API's CORS accepts only our own sites.
  Sessions end after 30 minutes idle or 12 hours.
- **CSRF:** the token is kept in memory only (never in localStorage) and sent as `X-CSRF-Token` on every change;
  the API also checks the `Origin`.
- **Fresh code for sensitive actions:** adding or changing staff and saving integration keys need an authenticator
  code from the last 5 minutes. The panel asks for it automatically and retries the action once.
- **Permissions:** the panel hides what a role can't use, but the API decides. Every route checks permissions, and
  PostgreSQL row-level security limits each person to their branches.
- **Content-Security-Policy:** no inline scripts or styles, no third-party code, no `eval`; sent by Caddy as a header
  (with `frame-ancestors 'none'`) and also embedded in the built `index.html`. No source maps in production.
- **No raw HTML:** an ESLint rule forbids `dangerouslySetInnerHTML`; React escapes everything else.
- **Not indexed:** `noindex`, `no-referrer`.

## Checks

```bash
pnpm typecheck && pnpm lint && pnpm build
```
