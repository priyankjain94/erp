/**
 * Talks to the same server (and so the same database) as the website: https://erp.makemyspace.in/api/v1.
 * - Login tokens: a short-lived access token in memory, the refresh token in the phone's secure storage.
 * - One renewal at a time, shared by every request that finds the login expired.
 * - The server leaves out data sections the app already has (X-State-Have); they are merged back here,
 *   so every caller always sees the whole state, exactly as the website does.
 * - The same save sent twice while the first is still running (double tap) is sent once.
 */
import Constants from 'expo-constants';
import * as SecureStore from './store';

export type Audience = 'staff' | 'customer';

const extra = (Constants.expoConfig?.extra || {}) as { apiUrl?: string };
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || extra.apiUrl || 'https://erp.makemyspace.in').replace(/\/$/, '');

const KEY_REFRESH = 'mms.refresh', KEY_AUD = 'mms.audience', KEY_PHONE = 'mms.phone';

let access: string | null = null;
let refreshToken: string | null = null;
let audience: Audience = 'staff';
let onLoggedOut: (() => void) | null = null;

export class ApiError extends Error {
  status: number; code?: string; data?: any;
  constructor(message: string, status: number, data?: any) { super(message); this.status = status; this.data = data; this.code = data?.error; }
}

export async function loadSession(): Promise<{ audience: Audience; phone: string } | null> {
  const [rt, aud, phone] = await Promise.all([SecureStore.getItem(KEY_REFRESH), SecureStore.getItem(KEY_AUD), SecureStore.getItem(KEY_PHONE)]);
  if (!rt) return null;
  refreshToken = rt; audience = aud === 'customer' ? 'customer' : 'staff';
  return { audience, phone: phone || '' };
}
async function saveSession(rt: string, aud: Audience, phone: string) {
  refreshToken = rt; audience = aud;
  await Promise.all([SecureStore.setItem(KEY_REFRESH, rt), SecureStore.setItem(KEY_AUD, aud), SecureStore.setItem(KEY_PHONE, phone)]);
}
export async function clearSession() {
  access = null; refreshToken = null; have = null; cache = null;
  await Promise.all([SecureStore.deleteItem(KEY_REFRESH), SecureStore.deleteItem(KEY_AUD), SecureStore.deleteItem(KEY_PHONE)]);
}
export function setLoggedOutHandler(fn: () => void) { onLoggedOut = fn; }
export const currentAudience = () => audience;

/* ---------- login ---------- */
export async function requestOtp(phone: string, aud: Audience): Promise<{ devCode?: string; message?: string }> {
  return raw('POST', '/auth/otp/request', { phone, audience: aud }, false);
}
export async function verifyOtp(phone: string, aud: Audience, code: string) {
  const r = await raw('POST', '/auth/otp/verify', { phone, audience: aud, code }, false);
  if (!r.accessToken || !r.refreshToken) throw new ApiError('Login failed. Please try again.', 500);
  access = r.accessToken; have = null; cache = null;
  await saveSession(r.refreshToken, aud, phone);
  return r;
}
export async function logout() {
  try { if (refreshToken) await raw('POST', '/auth/logout', { refreshToken, audience: audience === 'customer' ? 'customer' : 'user' }, false); } catch { /* offline is fine */ }
  await clearSession();
}

/* ---------- token renewal (single flight) ---------- */
let renewing: Promise<boolean> | null = null;
function renew(): Promise<boolean> {
  if (!renewing) renewing = (async () => {
    if (!refreshToken) return false;
    try {
      const res = await fetch(API_URL + '/api/v1/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken, audience: audience === 'customer' ? 'customer' : 'user' }) });
      if (res.status === 401) return false;
      if (!res.ok) throw new ApiError('No connection to the server.', res.status);
      const d = await res.json();
      access = d.accessToken;
      if (d.refreshToken) { refreshToken = d.refreshToken; await SecureStore.setItem(KEY_REFRESH, d.refreshToken); }
      return true;
    } catch (e) { if (e instanceof ApiError) throw e; throw new ApiError('No internet connection.', 0); }
  })().finally(() => { setTimeout(() => { renewing = null; }, 0); });
  return renewing;
}

/* ---------- state sections merge ---------- */
let have: Record<string, string> | null = null, cache: any = null;
function merge(st: any) {
  if (!st || !st.__h) return st;
  const full: any = {};
  for (const top of Object.keys(st)) {
    if (top === '__h') continue;
    const v = st[top];
    full[top] = v && typeof v === 'object' && !Array.isArray(v) ? { ...((cache && cache[top]) || {}), ...v } : v;
  }
  const h: Record<string, string> = {};
  for (const k of Object.keys(st.__h)) { const [t, n] = k.split('.'); h[k] = st[t] && Object.prototype.hasOwnProperty.call(st[t], n) ? st.__h[k] : ((have && have[k]) || st.__h[k]); }
  have = h; cache = full; return full;
}
/** Restore the last known state (from the phone's storage) so the next load only fetches what changed. */
export function primeState(st: any, hashes: Record<string, string> | null) { if (st && hashes) { cache = st; have = hashes; } }
export const stateHashes = () => have;

/* ---------- requests ---------- */
async function raw(method: string, path: string, body: unknown, authed = true): Promise<any> {
  const go = () => fetch(API_URL + '/api/v1' + path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(authed && access ? { Authorization: 'Bearer ' + access } : {}), ...(authed && have && access ? { 'X-State-Have': JSON.stringify(have) } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let res: Response;
  try {
    if (authed && !access && refreshToken) { if (!(await renew())) { await clearSession(); onLoggedOut?.(); throw new ApiError('Please log in again.', 401); } }
    res = await go();
    if (res.status === 401 && authed) {
      if (await renew()) res = await go();
      else { await clearSession(); onLoggedOut?.(); throw new ApiError('Please log in again.', 401); }
    }
  } catch (e) { if (e instanceof ApiError) throw e; throw new ApiError('No internet connection. Check your network and try again.', 0); }
  let data: any = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.message || `Something went wrong (${res.status}).`, res.status, data);
  if (data && data.__h) data = merge(data); else if (data && data.state && data.state.__h) data = { ...data, state: merge(data.state) };
  return data;
}

const inflight = new Map<string, Promise<any>>();
export function call<T = any>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  if (method === 'GET') return raw(method, path, body);
  const key = method + ' ' + path + ' ' + JSON.stringify(body ?? null);
  const hit = inflight.get(key); if (hit) return hit;
  const p = raw(method, path, body).finally(() => inflight.delete(key));
  inflight.set(key, p); return p;
}
export const busyCount = () => inflight.size;
