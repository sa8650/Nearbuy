import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { hasPermission } from "../../shared/domain";
import { api, onSignedOut, setCsrf, ApiError } from "./api";
import type { Session, SessionUser } from "./types";
interface Value { session: Session | null; user: SessionUser | null; error: ApiError | null; refresh: () => Promise<Session | null>; signOut: () => Promise<void>; can: (permission: string) => boolean }
const Context = createContext<Value | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null); const [error, setError] = useState<ApiError | null>(null);
  const refresh = useCallback(async () => { try { const s = await api.get<Session>("/session"); setCsrf(s.csrfToken); setSession(s); setError(null); return s; } catch (e) { setError(e as ApiError); return null; } }, []);
  useEffect(() => { void refresh(); }, [refresh]); useEffect(() => onSignedOut(() => { setSession((s) => { if (s?.user) void refresh(); return s; }); }), [refresh]);
  const value = useMemo<Value>(() => ({ session, user: session?.user ?? null, error, refresh, can: (p) => hasPermission(session?.user?.permissions, p), signOut: async () => { await api.post("/auth/logout"); await refresh(); } }), [session, error, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSession(): Value { const value = useContext(Context); if (!value) throw new Error("useSession needs SessionProvider"); return value; }
