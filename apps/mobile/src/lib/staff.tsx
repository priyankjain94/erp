/**
 * The staff data: the same /state the website loads (projects, items, tasks, leads, partners, users, roles).
 * Shown at once from the phone's saved copy, refreshed from the server, kept current every 60 s while the app
 * is open and when it comes back to the front. Every change goes through act(), which applies the fresh state
 * the server sends back.
 */
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, busyCount, call, primeState, stateHashes } from './api';
import { useToast } from '../ui';

export type Lead = { id: string; name: string; phone: string; source: string; sub: string; ref: string | null; showroom: string; stage: string; owner: string; value: number; interest: string; area: string; fu: string | null; lastIn: number | null; created: number; lostReason: string; dup: boolean; msgs: { from: string; text: string; t: number; tpl?: string; status: string }[]; timeline: { t: number; text: string; auto?: boolean }[]; quotes: { id: number; rev: number; total: number; status: string; at: number }[] };
export type Item = { id: string; code: string; projectId: string; room: string; roomName: string; type: string; wall: string; desc: string; stage: string; owner: string; target: string; installer: string | null; designer: string | null; drawings: { rev: string; at: number; approved: boolean; url: string | null; notes: string }[]; boxes: { n: number; label: string; got: boolean }[]; sessions: { start: number; end: number | null; reason: string }[]; checklist: Record<string, boolean>; installDone: boolean; signedOff: boolean; snags: { id: number; part: string; type: string; note: string; photo: string | null; status: string; at: number }[]; delivered: boolean; dispatch: { vehicle: string; boxes: number; date: string } | null; waiting: string; value: number | null };
export type Payment = { id: number; label: string; pct: number; amount: number; gate: string; received: boolean; paid: number };
export type Project = { id: string; code: string; leadId: string | null; customer: string; phone: string; address: string; pm: string; value: number; created: number; target: string; siteReady: boolean; notes: string; payments: Payment[]; activity: { t: number; text: string }[]; survey: { status: string; assignee: string | null; scheduled: number | null }; service: { id: number; no: string; text: string; status: string; at: number }[]; docs: { id: number; category: string; title: string; url: string | null; at: number }[] };
export type Task = { id: string; title: string; projectId: string | null; itemId: string | null; assignee: string; assigner: string; created: number; deadline: string; priority: 'normal' | 'urgent'; status: 'todo' | 'progress' | 'blocked' | 'done'; blockedReason: string; proof: string; verify: boolean; ext: { date: string; reason: string } | null; events: { e: string; by: string; note?: string; t: number }[] };
export type User = { id: string; name: string; role: string; title: string; phone: string; active: boolean };
export type Partner = { id: string; name: string; firm: string; type: string; phone: string; owner: string; active: boolean; stats: { leads: number; open: number; won: number } };
export type Auto = { id: string; name: string; on: boolean; tpl: string | null; approved: boolean | null };
export type StaffState = { erp: { me: string; projects: Project[]; items: Item[]; tasks: Task[]; users: User[]; roles: Record<string, Record<string, boolean>> }; crm: { leads: Lead[]; partners: Partner[]; autos: Auto[] }; server: { wa: any } };

type Ctx = {
  state: StaffState | null; loading: boolean; error: string; refreshing: boolean;
  refresh: (quiet?: boolean) => Promise<void>;
  act: <T = any>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown, ok?: string | ((r: T) => string)) => Promise<T | null>;
  me: User | null; can: (perm: string) => boolean; userName: (id: string | null | undefined) => string;
};
const StaffCtx = createContext<Ctx>(null as unknown as Ctx);
export const useStaff = () => useContext(StaffCtx);
const KEY = 'mms.staff.cache';

export function StaffDataProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [state, setState] = useState<StaffState | null>(null);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [error, setError] = useState('');
  const last = useRef(0), running = useRef(false);

  const apply = useCallback((st: StaffState) => {
    if (!st?.erp) return;
    setState(st); setError('');
    AsyncStorage.setItem(KEY, JSON.stringify({ state: st, hashes: stateHashes(), at: Date.now() })).catch(() => {});
  }, []);

  const refresh = useCallback(async (quiet = false) => {
    if (running.current) return;
    running.current = true; if (!quiet) setRefreshing(true);
    try { apply(await call<StaffState>('GET', '/state')); last.current = Date.now(); }
    catch (e) { if (!quiet) setError(e instanceof Error ? e.message : 'Could not load.'); }
    finally { running.current = false; setRefreshing(false); setLoading(false); }
  }, [apply]);

  // saved copy first, then the server
  useEffect(() => {
    (async () => {
      try { const raw = await AsyncStorage.getItem(KEY); if (raw) { const c = JSON.parse(raw); primeState(c.state, c.hashes); setState(c.state); setLoading(false); } } catch { /* ignore */ }
      refresh(true);
    })();
  }, [refresh]);

  // keep current: every 60 s in front, and when the app comes back
  useEffect(() => {
    const t = setInterval(() => { if (AppState.currentState === 'active' && !busyCount() && Date.now() - last.current > 55000) refresh(true); }, 60000);
    const sub = AppState.addEventListener('change', s => { if (s === 'active' && Date.now() - last.current > 15000) refresh(true); });
    return () => { clearInterval(t); sub.remove(); };
  }, [refresh]);

  const act = useCallback(async <T,>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown, ok?: string | ((r: T) => string)) => {
    try {
      const r: any = await call(method, path, body);
      if (r?.state?.erp) apply(r.state); else refresh(true);
      const msg = typeof ok === 'function' ? ok(r) : ok;
      if (msg) toast(msg);
      return r as T;
    } catch (e) {
      toast(e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong.', 'error');
      return null;
    }
  }, [apply, refresh, toast]);

  const me = useMemo(() => state?.erp.users.find(u => u.id === state.erp.me) || null, [state]);
  const can = useCallback((perm: string) => { if (!me || !state) return false; if (me.role === 'admin') return true; return !!state.erp.roles?.[me.role]?.[perm]; }, [me, state]);
  const userName = useCallback((id: string | null | undefined) => (id && state?.erp.users.find(u => u.id === id)?.name) || '', [state]);
  return <StaffCtx.Provider value={{ state, loading, error, refreshing, refresh, act, me, can, userName }}>{children}</StaffCtx.Provider>;
}
