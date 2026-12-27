export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details: Record<string, any> = {}) { super(message); }
  get fields(): Record<string, string> { return (this.details.fields as Record<string, string> | undefined) ?? {}; }
}
let csrf = "guest";
export const setCsrf = (token: string | null): void => { csrf = token ?? "guest"; };
const listeners = new Set<() => void>();
export const onSignedOut = (fn: () => void): (() => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers["content-type"] = "application/json";
  if (method !== "GET") headers["x-csrf-token"] = csrf;
  let res: Response;
  try { res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body) }); }
  catch { throw new ApiError(0, "OFFLINE", navigator.onLine ? "The server could not be reached. Try again." : "You are offline. Reconnect and try again."); }
  const data = await res.json().catch(() => null) as { error?: { code: string; message: string; details?: Record<string, any> } } | null;
  if (!res.ok) {
    if (res.status === 401 && data?.error?.code !== "INVALID_CREDENTIALS") listeners.forEach((fn) => fn());
    throw new ApiError(res.status, data?.error?.code ?? "UNKNOWN", data?.error?.message ?? "Something went wrong. Try again.", data?.error?.details);
  }
  return data as T;
}
export const api = {
  get: <T,>(path: string) => send<T>("GET", path),
  post: <T = { ok: true }>(path: string, body: unknown = {}) => send<T>("POST", path, body),
  put: <T = { ok: true }>(path: string, body: unknown = {}) => send<T>("PUT", path, body),
  patch: <T = { ok: true }>(path: string, body: unknown = {}) => send<T>("PATCH", path, body),
  delete: <T = { ok: true }>(path: string) => send<T>("DELETE", path, {}),
};
export const query = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) q.set(k, String(v));
  const value = q.toString(); return value ? `?${value}` : "";
};
export async function upload(purpose: string, file: File): Promise<{ id: string; url: string | null; thumbUrl: string | null }> {
  const form = new FormData(); form.set("purpose", purpose); form.set("file", file);
  return api.post("/uploads", form);
}
