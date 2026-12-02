/**
 * Phone app notifications through the Expo push service. The app registers its Expo push token after login;
 * changes that need someone's attention queue a 'push.send' job (inside the same transaction, so a push only
 * goes out when the change is saved).
 */
import { z } from 'zod';
import { config } from '../core/config.js';
import { db, many, type Q } from '../core/db.js';
import { Router } from '../core/http.js';
import { enqueue, registerJob } from '../core/jobs.js';
import { log } from '../core/util.js';
import { authenticate } from '../modules/auth.js';
import { HttpError } from '../core/util.js';

export interface PushMsg { title: string; body: string; data?: Record<string, unknown> }

/** Queue a notification to staff (user ids) and/or customers (customer ids). Cheap when nobody has the app. */
export async function notify(q: Q, to: { users?: (string | null | undefined)[]; customers?: (number | null | undefined)[] }, msg: PushMsg) {
  const users = [...new Set((to.users || []).filter(Boolean))] as string[];
  const customers = [...new Set((to.customers || []).filter(x => x !== null && x !== undefined))] as number[];
  if (!users.length && !customers.length) return;
  await enqueue('push.send', { users, customers, msg: { title: msg.title.slice(0, 120), body: msg.body.slice(0, 300), data: msg.data || {} } }, { q, maxAttempts: 3 });
}

const PUSH_URL = () => process.env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send';

registerJob('push.send', async ({ users, customers, msg }) => {
  const rows = await many(db, `select token from push_tokens where user_id = any($1::text[]) or customer_id = any($2::int[])`, [users || [], customers || []]);
  if (!rows.length) return;
  if (config.NODE_ENV === 'test' && !process.env.EXPO_PUSH_URL) return;
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const res = await fetch(PUSH_URL(), {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' },
      body: JSON.stringify(batch.map(r => ({ to: r.token, title: msg.title, body: msg.body, data: msg.data, sound: 'default', priority: 'high', channelId: 'default' })))
    });
    if (!res.ok) throw new Error(`Expo push ${res.status}`);
    const out: any = await res.json().catch(() => ({}));
    const gone = (out.data || []).map((t: any, j: number) => t?.status === 'error' && t?.details?.error === 'DeviceNotRegistered' ? batch[j].token : null).filter(Boolean);
    if (gone.length) { await db.query('delete from push_tokens where token = any($1::text[])', [gone]); log.info('push tokens removed', gone.length); }
  }
});

const RegZ = z.object({ token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[^\]]{8,200}\]$/, 'Not an Expo push token'), platform: z.enum(['ios', 'android', 'web', '']).default('') });

export function pushRoutes(r: Router) {
  r.post('/api/v1/push/register', async ctx => {
    const p = await authenticate(ctx); if (!p) throw new HttpError(401, 'Please log in again.', 'unauthenticated');
    const b = RegZ.parse(ctx.body);
    await db.query(`insert into push_tokens(token, user_id, customer_id, platform) values ($1,$2,$3,$4)
      on conflict (token) do update set user_id = excluded.user_id, customer_id = excluded.customer_id, platform = excluded.platform, last_seen = now()`,
      [b.token, p.type === 'user' ? p.user.id : null, p.type === 'customer' ? p.customer.id : null, b.platform]);
    return { ok: true };
  });
  r.post('/api/v1/push/unregister', async ctx => {
    const token = String(ctx.body?.token || '');
    if (token) await db.query('delete from push_tokens where token = $1', [token]);
    return { ok: true };
  });
}
