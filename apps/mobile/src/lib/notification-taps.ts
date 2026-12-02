import { useEffect } from 'react';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';

/** A tapped notification opens the lead, task or item it is about. */
export function useNotificationTaps(audience: string | undefined) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const d = last?.notification.request.content.data as { kind?: string; id?: string } | undefined;
    if (!d?.kind || !audience) return;
    const t = setTimeout(() => {
      if (audience === 'customer') router.navigate('/home');
      else if (d.kind === 'lead' && d.id) router.navigate(`/leads/${d.id}`);
      else if (d.kind === 'task' && d.id) router.navigate(`/tasks/${d.id}`);
      else if (d.kind === 'item' && d.id) router.navigate(`/projects/item/${d.id}`);
    }, 400);
    return () => clearTimeout(t);
  }, [last, audience]);
}
