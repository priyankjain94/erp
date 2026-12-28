import { config, waVerifyToken } from './core/config.js';
import { db } from './core/db.js';
import { send, Router, createServer } from './core/http.js';
import { HttpError } from './core/util.js';
import { installInbound } from './integrations/inbound.js';
import { ingestLeadgenWebhook } from './integrations/metaLeads.js';
import { storageRoutes } from './integrations/storage.js';
import { pushRoutes } from './integrations/push.js';
import { ingestWhatsAppWebhook, forwardWebhook, validSignature, verifyHandshake } from './integrations/whatsapp.js';
import { adminRoutes } from './modules/admin.js';
import { authRoutes } from './modules/auth.js';
import { crmRoutes } from './modules/crm.js';
import { businessRoutes } from './modules/business.js';
import { supportRoutes } from './modules/support.js';
import { customerRoutes } from './modules/customer.js';
import { opsRoutes } from './modules/ops.js';
import { taskRoutes } from './modules/tasks.js';
import { scopeRoutes } from './modules/scope.js';
import { workflowRoutes } from './modules/workflow.js';
import { engine } from './proposals/engine.js';
import { orderRoutes } from './proposals/orders.js';
export function buildApp() {
    const r = new Router();
    r.get('/api/health', async () => {
        // dbMs = one round trip to the database; it should be under 10 ms when the app and database are in the same region
        const t = [];
        for (let i = 0; i < 3; i++) {
            const s = performance.now();
            await db.query('select 1');
            t.push(Math.round(performance.now() - s));
        }
        return { ok: true, time: new Date().toISOString(), version: '1.22.0', dbMs: Math.min(...t), dbMsFirst: t[0], engine };
    });
    // Meta webhooks: GET handshake + signed POSTs. Always answer 200 quickly; processing happens in jobs.
    r.get('/api/v1/webhooks/whatsapp', ctx => {
        const c = verifyHandshake(ctx.query, waVerifyToken());
        if (c === null)
            throw new HttpError(403, 'Forbidden', 'forbidden');
        send(ctx.res, 200, c);
    });
    r.post('/api/v1/webhooks/whatsapp', async (ctx) => {
        if (!validSignature(ctx.rawBody, ctx.req.headers['x-hub-signature-256']))
            throw new HttpError(401, 'Bad signature', 'bad_signature');
        const payload = JSON.parse(ctx.rawBody.toString('utf8') || '{}');
        await ingestWhatsAppWebhook(payload);
        forwardWebhook(ctx.rawBody, payload, ctx.req.headers['x-hub-signature-256']);
        return { ok: true };
    });
    r.get('/api/v1/webhooks/meta-leads', ctx => {
        const c = verifyHandshake(ctx.query, config.META_LEADS_VERIFY_TOKEN);
        if (c === null)
            throw new HttpError(403, 'Forbidden', 'forbidden');
        send(ctx.res, 200, c);
    });
    r.post('/api/v1/webhooks/meta-leads', async (ctx) => {
        if (!validSignature(ctx.rawBody, ctx.req.headers['x-hub-signature-256']))
            throw new HttpError(401, 'Bad signature', 'bad_signature');
        const n = await ingestLeadgenWebhook(JSON.parse(ctx.rawBody.toString('utf8') || '{}'));
        return { ok: true, queued: n };
    });
    authRoutes(r);
    adminRoutes(r);
    crmRoutes(r);
    opsRoutes(r);
    taskRoutes(r);
    scopeRoutes(r);
    workflowRoutes(r);
    customerRoutes(r);
    businessRoutes(r);
    supportRoutes(r);
    storageRoutes(r);
    pushRoutes(r);
    orderRoutes(r);
    installInbound();
    return createServer(r);
}
