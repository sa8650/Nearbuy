import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T>(); const [error, setError] = useState<ApiError | null>(null); const [loading, setLoading] = useState(Boolean(path));
  const reload = useCallback(async () => { if (!path) return; setLoading(true); try { setData(await api.get<T>(path)); setError(null); } catch (e) { setError(e as ApiError); } finally { setLoading(false); } }, [path]);
  useEffect(() => { setData(undefined); setError(null); if (!path) { setLoading(false); return; } void reload(); }, [reload, path]);
  return { data, error, loading, reload };
}
export function useDebounced<T>(value: T, delay = 250): T { const [v, setV] = useState(value); useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]); return v; }
export function useStored(key: string): [string, (v: string) => void] { const [value, setValue] = useState(() => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } }); const save = (v: string) => { setValue(v); try { localStorage.setItem(key, v); } catch { /* private mode */ } }; return [value, save]; }
