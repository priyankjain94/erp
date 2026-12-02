/** The customer's own projects, items, team and tickets (GET /customer/state), refreshed like the staff data. */
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { call } from './api';
import { useToast } from '../ui';
import type { Item, Project } from './staff';

export type CustomerState = { projects: (Project & { changes: { id: number; itemId: string | null; desc: string; amount: number | null; days: number; status: string }[]; feedback: { rating: number } | null; receipts: { id: number; no: string; amount: number; on: string; mode: string }[] })[]; items: (Item & { customerStage: string })[]; staff: { id: string; name: string; phone: string }[]; tickets: { id: number; no: string; text: string; status: string; statusName?: string; at: number; category: string }[] };
type Ctx = { state: CustomerState | null; loading: boolean; refreshing: boolean; error: string; refresh: (quiet?: boolean) => Promise<void>; act: (path: string, body?: unknown, ok?: string) => Promise<boolean> };
const CustomerCtx = createContext<Ctx>(null as unknown as Ctx);
export const useCustomer = () => useContext(CustomerCtx);
const KEY = 'mms.customer.cache';

export function CustomerDataProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [state, setState] = useState<CustomerState | null>(null);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false), [error, setError] = useState('');
  const last = useRef(0);
  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true);
    try { const r = await call<{ state: CustomerState }>('GET', '/customer/state'); const st = r.state; setState(st); setError(''); last.current = Date.now(); AsyncStorage.setItem(KEY, JSON.stringify(st)).catch(() => {}); }
    catch (e) { if (!quiet) setError(e instanceof Error ? e.message : 'Could not load.'); }
    finally { setRefreshing(false); setLoading(false); }
  }, []);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then(raw => { const c = raw ? JSON.parse(raw) : null; if (c?.projects) { setState(c); setLoading(false); } }).catch(() => {}).finally(() => refresh(true));
    const sub = AppState.addEventListener('change', s => { if (s === 'active' && Date.now() - last.current > 15000) refresh(true); });
    return () => sub.remove();
  }, [refresh]);
  const act = useCallback(async (path: string, body?: unknown, ok?: string) => {
    try { await call('POST', path, body); if (ok) toast(ok); await refresh(true); return true; }
    catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong.', 'error'); return false; }
  }, [refresh, toast]);
  return <CustomerCtx.Provider value={{ state, loading, refreshing, error, refresh, act }}>{children}</CustomerCtx.Provider>;
}
