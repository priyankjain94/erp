import { Redirect } from 'expo-router';
import { useSession } from '@/lib/session';

/** Start-up: send each person to their home. */
export default function Index() {
  const { session } = useSession();
  if (!session) return <Redirect href="/sign-in" />;
  return <Redirect href={session.audience === 'customer' ? '/home' : '/today'} />;
}
