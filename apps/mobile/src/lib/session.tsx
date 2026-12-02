import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Audience, loadSession, logout, setLoggedOutHandler, verifyOtp } from './api';
import { registerPush, unregisterPush } from './push';

type Session = { audience: Audience; phone: string } | null;
type Ctx = { session: Session; ready: boolean; signIn: (phone: string, aud: Audience, code: string) => Promise<void>; signOut: () => Promise<void> };
const SessionCtx = createContext<Ctx>({ session: null, ready: false, signIn: async () => {}, signOut: async () => {} });
export const useSession = () => useContext(SessionCtx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setLoggedOutHandler(() => setSession(null));
    loadSession().then(s => { setSession(s); setReady(true); if (s) registerPush(); }).catch(() => setReady(true));
  }, []);
  const signIn = useCallback(async (phone: string, aud: Audience, code: string) => {
    await verifyOtp(phone, aud, code);
    setSession({ audience: aud, phone });
    registerPush();
  }, []);
  const signOut = useCallback(async () => {
    await unregisterPush();
    await logout();
    await AsyncStorage.multiRemove(['mms.staff.cache', 'mms.customer.cache']);
    setSession(null);
  }, []);
  return <SessionCtx.Provider value={{ session, ready, signIn, signOut }}>{children}</SessionCtx.Provider>;
}
