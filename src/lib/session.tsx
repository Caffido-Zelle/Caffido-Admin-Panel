import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiFailure, type Branch, type Me, ok, onUnauthenticated, setCsrf } from './api';

interface Session {
  me: Me;
  can: (permission: string) => boolean;
  branches: Branch[];
  branchId: string;
  setBranchId: (id: string) => void;
  signOut: () => Promise<void>;
  /** Runs a sensitive change; if the API asks for a fresh authenticator code, asks for it and retries once. */
  withReauth: <T>(fn: () => Promise<T>) => Promise<T>;
}
const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('No session');
  return v;
};

type ReauthAsk = { resolve: (code: string | null) => void } | null;
const ReauthCtx = createContext<{ ask: ReauthAsk; answer: (code: string | null) => void } | null>(null);
export const useReauthPrompt = () => useContext(ReauthCtx);

const BRANCH_KEY = 'caffido-admin-branch';

export function SessionGate({ signedIn, signedOut }: { signedIn: ReactNode; signedOut: (onDone: () => void) => ReactNode }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    retry: false,
    queryFn: async () => {
      const r = await api.GET('/auth/staff/me');
      if (r.response.status === 401) return null;
      const data = ok(r);
      setCsrf(data.csrfToken ?? null);
      return data;
    },
  });
  useEffect(() => {
    onUnauthenticated(() => {
      setCsrf(null);
      qc.setQueryData(['me'], null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    });
  }, [qc]);

  if (me.isPending) return <div className="grid h-full place-items-center text-sm text-mute">Loading…</div>;
  if (!me.data) return <>{signedOut(() => void me.refetch())}</>;
  return <SignedIn me={me.data}>{signedIn}</SignedIn>;
}

function SignedIn({ me, children }: { me: Me; children: ReactNode }) {
  const qc = useQueryClient();
  const branchesQ = useQuery({ queryKey: ['branches'], queryFn: async () => ok(await api.GET('/branches')) });
  const branches = useMemo(
    () => (branchesQ.data ?? []).filter((b) => me.branches === 'all' || me.branches.includes(b.id)),
    [branchesQ.data, me.branches],
  );
  const [picked, setPicked] = useState<string | null>(() => {
    try {
      return localStorage.getItem(BRANCH_KEY);
    } catch {
      return null;
    }
  });
  const branchId = branches.find((b) => b.id === picked)?.id ?? branches[0]?.id ?? '';
  const setBranchId = useCallback((id: string) => {
    setPicked(id);
    try {
      localStorage.setItem(BRANCH_KEY, id);
    } catch {
      /* not essential */
    }
  }, []);

  const [ask, setAsk] = useState<ReauthAsk>(null);
  const askRef = useRef<ReauthAsk>(null);
  const requestCode = useCallback(
    () =>
      new Promise<string | null>((resolve) => {
        const a = { resolve };
        askRef.current = a;
        setAsk(a);
      }),
    [],
  );
  const answer = useCallback((code: string | null) => {
    askRef.current?.resolve(code);
    askRef.current = null;
    setAsk(null);
  }, []);

  const withReauth = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        if (!(e instanceof ApiFailure) || e.code !== 'reauth_required') throw e;
        for (;;) {
          const code = await requestCode();
          if (!code) throw new ApiFailure('cancelled', 'Cancelled.');
          const r = await api.POST('/auth/staff/reauth', { body: { code } });
          if (r.response.ok) break;
          // Wrong code: ask again (the API rate-limits and locks after repeated failures).
        }
        return fn();
      }
    },
    [requestCode],
  );

  /**
   * Ends the session on the server, then returns to sign-in. The security token can be out of date (signed in again
   * in another tab), so a refusal fetches the current one and tries once more. Nothing is hidden: if the server
   * can't be reached, the person is told they are still signed in.
   */
  const signOut = useCallback(async () => {
    const post = () => api.POST('/auth/staff/logout').then((r) => r.response.status, () => 0);
    let status = await post();
    if (status === 403) {
      const r = await api.GET('/auth/staff/me').catch(() => null);
      if (r?.data) setCsrf(r.data.csrfToken ?? null);
      status = await post();
    }
    if (status !== 204 && status !== 200 && status !== 401) throw new Error('Couldn’t log out. Check your connection and try again.');
    setCsrf(null);
    // Keep the "me" entry itself: the sign-in gate is watching it, and must see it become empty.
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    qc.setQueryData(['me'], null);
    window.history.replaceState(null, '', '/');
  }, [qc]);

  const perms = useMemo(() => new Set(me.permissions), [me.permissions]);
  const value = useMemo<Session>(
    () => ({ me, can: (p) => perms.has(p), branches, branchId, setBranchId, signOut, withReauth }),
    [me, perms, branches, branchId, setBranchId, signOut, withReauth],
  );
  if (branchesQ.isPending) return <div className="grid h-full place-items-center text-sm text-mute">Loading…</div>;
  return (
    <Ctx.Provider value={value}>
      <ReauthCtx.Provider value={{ ask, answer }}>{children}</ReauthCtx.Provider>
    </Ctx.Provider>
  );
}
