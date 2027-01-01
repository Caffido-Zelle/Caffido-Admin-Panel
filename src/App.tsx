import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider, useRouterState } from '@tanstack/react-router';
import {
  Armchair, LifeBuoy, Smartphone, Bell, Mail, Bike, Boxes, Calculator, ClipboardList, Globe, LayoutDashboard, LineChart, Megaphone, Gift, Settings as SettingsIcon, Users, Loader2, LogOut, Menu as MenuIcon, FileChartColumn, ReceiptText, Wallet, Moon,  Store, Sun, UserCog, UtensilsCrossed, X,
} from 'lucide-react';
import { type ComponentType, useState, useSyncExternalStore } from 'react';
import { Logo } from './components/Logo';
import { ReauthDialog } from './components/ReauthDialog';
import { SessionGate, useSession } from './lib/session';
import { Account } from './pages/Account';
import { BranchSettings } from './pages/BranchSettings';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { MenuPage } from './pages/Menu';
import { OrdersPage } from './pages/Orders';
import { DrawerPage } from './pages/Drawer';
import { ExpensesPage } from './pages/Expenses';
import { ReportsPage } from './pages/Reports';
import { PosPage } from './pages/Pos';
import { StaffPage } from './pages/Staff';
import { WebsitePage } from './pages/Website';
import { TablesPage } from './pages/Tables';
import { DispatchPage } from './pages/Dispatch';
import { CustomersPage } from './pages/Customers';
import { InventoryPage } from './pages/Inventory';
import { MarketingPage } from './pages/Marketing';
import { RewardsPage } from './pages/Rewards';
import { AnalyticsPage } from './pages/Analytics';
import { NotificationsPage } from './pages/Notifications';
import { AppPopupPage } from './pages/AppPopup';
import { EmailsPage } from './pages/Emails';
import { SettingsPage } from './pages/Settings';
import { SupportPage } from './pages/Support';
import { Select } from './components/pickers';

interface Nav { to: string; label: string; icon: ComponentType<{ size?: number }>; perm: string | null; page: ComponentType }
// Same order, names and icons as the approved admin console. Pages appear here only once they are built.
const NAV: Nav[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, perm: 'orders.read', page: Dashboard },
  { to: '/pos', label: 'Point of sale', icon: Calculator, perm: 'orders.create.pos', page: PosPage },
  { to: '/drawer', label: 'Cash drawer', icon: Wallet, perm: 'drawer.use', page: DrawerPage },
  { to: '/orders', label: 'Orders', icon: ClipboardList, perm: 'orders.read', page: OrdersPage },
  { to: '/dispatch', label: 'Riders & dispatch', icon: Bike, perm: 'dispatch.manage', page: DispatchPage },
  { to: '/tables', label: 'Tables & bookings', icon: Armchair, perm: 'tables.manage', page: TablesPage },
  { to: '/menu', label: 'Menu', icon: UtensilsCrossed, perm: 'menu.read', page: MenuPage },
  { to: '/inventory', label: 'Inventory', icon: Boxes, perm: 'inventory.read', page: InventoryPage },
  { to: '/customers', label: 'Customers', icon: Users, perm: 'customers.read', page: CustomersPage },
  { to: '/support', label: 'Support', icon: LifeBuoy, perm: 'support.manage', page: SupportPage },
  { to: '/marketing', label: 'Marketing', icon: Megaphone, perm: 'marketing.manage', page: MarketingPage },
  { to: '/rewards', label: 'Rewards & games', icon: Gift, perm: 'marketing.manage', page: RewardsPage },
  { to: '/notifications', label: 'Notifications', icon: Bell, perm: 'marketing.manage', page: NotificationsPage },
  { to: '/app-popup', label: 'App pop-up', icon: Smartphone, perm: 'marketing.manage', page: AppPopupPage },
  { to: '/emails', label: 'Emails', icon: Mail, perm: 'settings.manage', page: EmailsPage },
  { to: '/expenses', label: 'Expenses & accounts', icon: ReceiptText, perm: 'expenses.manage', page: ExpensesPage },
  { to: '/reports', label: 'Reports', icon: FileChartColumn, perm: 'finance.read', page: ReportsPage },
  { to: '/analytics', label: 'Analytics', icon: LineChart, perm: 'reports.read', page: AnalyticsPage },
  { to: '/website', label: 'Website', icon: Globe, perm: 'pagebuilder.manage', page: WebsitePage },
  { to: '/staff', label: 'Staff', icon: UserCog, perm: 'staff.read', page: StaffPage },
  { to: '/branch', label: 'Branches', icon: Store, perm: 'branches.ops.update', page: BranchSettings },
  { to: '/settings', label: 'Settings', icon: SettingsIcon, perm: 'integrations.manage', page: SettingsPage },
  { to: '/account', label: 'My account', icon: UserCog, perm: null, page: Account },
];
const SIDEBAR = NAV.filter((n) => n.to !== '/account');
const ACCOUNT: string = '/account';

function Guard({ item }: { item: Nav }) {
  const { can } = useSession();
  if (item.perm && !can(item.perm)) return <p className="text-sm text-mute">You don’t have access to this page.</p>;
  const Page = item.page;
  return <Page />;
}

const themeSub = (fn: () => void) => {
  const o = new MutationObserver(fn);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => o.disconnect();
};
function ThemeButton() {
  const theme = useSyncExternalStore(themeSub, () => document.documentElement.dataset.theme ?? 'light');
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('caffido-admin-theme', next);
    } catch {
      /* not essential */
    }
  };
  return (
    <button type="button" onClick={flip} className="flex h-10 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-mute hover:bg-line/50 hover:text-ink">
      {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />} {theme === 'dark' ? 'Light theme' : 'Dark theme'}
    </button>
  );
}

function LogOutButton() {
  const { signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await signOut(); // The page returns to sign-in, so this button is gone afterwards.
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t log out. Try again.');
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void go()} className="flex h-10 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-semibold text-bad transition hover:bg-bad/10 disabled:opacity-60">
        {busy ? <Loader2 size={17} className="animate-spin" /> : <LogOut size={17} />} {busy ? 'Logging out…' : 'Log out'}
      </button>
      {error && <p role="alert" className="px-3.5 text-xs text-bad">{error}</p>}
    </>
  );
}

function Shell() {
  const { me, can, branches, branchId, setBranchId } = useSession();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const items = SIDEBAR.filter((n) => !n.perm || can(n.perm));
  const side = (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-line bg-side text-onside">
      <div className="flex items-start justify-between px-6 pb-2 pt-6">
        <div>
          <Logo className="h-11 w-auto text-acc" />
          <p className="mt-2 pl-1 text-[10px] uppercase tracking-[0.25em] text-mute">Admin console</p>
        </div>
        <button type="button" className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={18} /></button>
      </div>
      {branches.length > 1 && (
        <label className="mx-4 mt-3 block text-xs">
          <span className="mb-1 block pl-1 text-mute">Branch</span>
          <Select className="input" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </label>
      )}
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-4" aria-label="Admin">
        {items.map((n) => {
          const active = n.to === '/' ? path === '/' : path.startsWith(n.to);
          const Icon = n.icon;
          return (
            <Link key={n.to} to={n.to} onClick={() => setOpen(false)} aria-current={active ? 'page' : undefined} className={`flex h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition ${active ? 'bg-acc text-onacc shadow-soft' : 'text-mute hover:bg-line/50 hover:text-ink'}`}>
              <Icon size={18} /> {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-2 p-4">
        <ThemeButton />
        <div className="flex items-center gap-3 rounded-[14px] border border-line bg-panel p-3">
          <Link to={ACCOUNT} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-3" title="My account">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-acc text-sm font-bold text-onacc">{me.name.trim()[0]?.toUpperCase()}</span>
            <span className="min-w-0">
              <b className="block truncate text-sm">{me.name}</b>
              <span className="block truncate text-xs capitalize text-mute">{me.role.replace('_', ' ')}</span>
            </span>
          </Link>
        </div>
        <LogOutButton />
      </div>
    </aside>
  );
  return (
    <div className="flex h-full">
      <div className="hidden lg:block">{side}</div>
      {open && <div className="fixed inset-0 z-40 flex lg:hidden"><div className="h-full">{side}</div><button type="button" aria-label="Close menu" className="flex-1 bg-black/40" onClick={() => setOpen(false)} /></div>}
      <main className="min-w-0 flex-1 overflow-y-auto bg-bg">
        <div className="flex h-14 items-center gap-3 border-b border-line bg-side px-4 lg:hidden">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open menu"><MenuIcon size={20} /></button>
          <Logo className="h-8 w-auto text-acc" />
        </div>
        <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8"><Outlet /></div>
      </main>
      <ReauthDialog />
    </div>
  );
}

const root = createRootRoute({ component: Shell });
const routes = NAV.map((item) => createRoute({ getParentRoute: () => root, path: item.to, component: () => <Guard item={item} /> }));
const router = createRouter({ routeTree: root.addChildren(routes), defaultNotFoundComponent: () => <p className="text-sm text-mute">Page not found.</p> });
declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}

export function App() {
  return <SessionGate signedOut={(done) => <Login onDone={done} />} signedIn={<RouterProvider router={router} />} />;
}
