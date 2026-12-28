import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../core/config.js';
import { db, one } from '../core/db.js';
import { parse } from '../core/http.js';
import { bad, HttpError, notFound, randomId } from '../core/util.js';
import { authenticate } from '../modules/auth.js';
/* Files (photos, drawings) are private. The API hands out short-lived signed URLs.
   STORAGE_DRIVER=local keeps files on disk (single server); db keeps them inside PostgreSQL (hosts with a temporary disk, e.g. Render free);
   s3 works with AWS S3, Cloudflare R2, MinIO, Hostinger object storage. */
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4'];
const sign = (s) => crypto.createHmac('sha256', config.JWT_SECRET).update(s).digest('base64url').slice(0, 32);
export function signedFileUrl(ref, ttlSec = 3600 * 24, name) {
    if (!ref || !ref.startsWith('upload:'))
        return ref || null;
    const id = ref.slice(7), exp = Math.floor(Date.now() / 1000) + ttlSec;
    return `/api/v1/files/${id}?exp=${exp}&sig=${sign(id + ':' + exp)}${name ? '&name=' + encodeURIComponent(name) : ''}`;
}
/** Store bytes the server made itself (proposal PDFs, DXF, spreadsheets). Returns the `upload:` ref. */
export async function saveFile(data, contentType, ext, owner) {
    const id = randomId(12) + ext, key = `uploads/${new Date().toISOString().slice(0, 7)}/${id}`;
    await db.query('insert into uploads(id, owner_type, owner_id, content_type, size, path) values ($1,$2,$3,$4,$5,$6)', [id, owner.type === 'system' ? 'user' : owner.type, owner.id, contentType, data.length, key]);
    if (config.STORAGE_DRIVER === 'db')
        await db.query(`insert into upload_blobs(id, data) values ($1, decode($2, 'hex'))`, [id, data.toString('hex')]);
    else if (config.STORAGE_DRIVER === 's3') {
        const res = await fetch(s3Presign('PUT', key), { method: 'PUT', body: data });
        if (!res.ok)
            throw new Error('Could not store the file (' + res.status + ')');
    }
    else {
        const file = path.resolve(config.STORAGE_LOCAL_DIR, key);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, data);
    }
    return 'upload:' + id;
}
const dispo = (name) => name ? { 'Content-Disposition': `attachment; filename="${name.replace(/[^\w .()-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}` } : {};
/* ---------- AWS Signature V4 presign (S3-compatible) ---------- */
function hmac(key, s) { return crypto.createHmac('sha256', key).update(s).digest(); }
export function s3Presign(method, key, expires = 900, contentType) {
    const host = new URL(config.S3_ENDPOINT || `https://s3.${config.S3_REGION}.amazonaws.com`).host;
    const now = new Date();
    const amz = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const date = amz.slice(0, 8);
    const scope = `${date}/${config.S3_REGION}/s3/aws4_request`;
    const pathPart = `/${config.S3_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;
    const qs = new URLSearchParams({ 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${config.S3_ACCESS_KEY}/${scope}`, 'X-Amz-Date': amz, 'X-Amz-Expires': String(expires), 'X-Amz-SignedHeaders': 'host' });
    const canonQs = [...qs.entries()].sort().map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    const canon = [method, pathPart, canonQs, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const toSign = ['AWS4-HMAC-SHA256', amz, scope, crypto.createHash('sha256').update(canon).digest('hex')].join('\n');
    const k = hmac(hmac(hmac(hmac('AWS4' + config.S3_SECRET_KEY, date), config.S3_REGION), 's3'), 'aws4_request');
    const sig = crypto.createHmac('sha256', k).update(toSign).digest('hex');
    void contentType;
    return `https://${host}${pathPart}?${canonQs}&X-Amz-Signature=${sig}`;
}
/** The bytes of an uploaded file (for sending it on, e.g. to WhatsApp). */
export async function readUpload(ref) {
    const id = ref.replace(/^upload:/, '');
    const u = await one(db, 'select * from uploads where id = $1', [id]);
    if (!u)
        throw notFound('File not found');
    let data;
    if (config.STORAGE_DRIVER === 'db') {
        const blob = await one(db, `select encode(data, 'base64') b64 from upload_blobs where id = $1`, [id]);
        if (!blob)
            throw bad('The file did not finish uploading. Please upload it again.');
        data = Buffer.from(String(blob.b64).replace(/\s/g, ''), 'base64');
    }
    else if (config.STORAGE_DRIVER === 's3') {
        const res = await fetch(s3Presign('GET', u.path, 300));
        if (!res.ok)
            throw bad('Could not read the file from storage.');
        data = Buffer.from(await res.arrayBuffer());
    }
    else {
        const file = path.resolve(config.STORAGE_LOCAL_DIR, u.path);
        if (!fs.existsSync(file))
            throw bad('The file did not finish uploading. Please upload it again.');
        data = fs.readFileSync(file);
    }
    return { data, contentType: u.content_type, id };
}
export function storageRoutes(r) {
    /** Step 1: ask for an upload slot. Step 2: PUT the bytes to uploadUrl. Step 3: save `ref` on the record. */
    r.post('/api/v1/uploads', async (ctx) => {
        const p = ctx.auth || await authenticate(ctx);
        if (!p)
            throw new HttpError(401, 'Please log in again.', 'unauthenticated');
        const b = parse(z.object({ contentType: z.enum(ALLOWED), size: z.number().int().positive().max(config.MAX_UPLOAD_MB * 1024 * 1024) }), ctx.body);
        const id = randomId(12) + (b.contentType === 'application/pdf' ? '.pdf' : b.contentType === 'video/mp4' ? '.mp4' : b.contentType === 'image/png' ? '.png' : b.contentType === 'image/webp' ? '.webp' : '.jpg');
        const owner = p.type === 'user' ? p.user.id : String(p.customer.id);
        const key = `uploads/${new Date().toISOString().slice(0, 7)}/${id}`;
        await db.query('insert into uploads(id, owner_type, owner_id, content_type, size, path) values ($1,$2,$3,$4,$5,$6)', [id, p.type, owner, b.contentType, b.size, key]);
        const uploadUrl = config.STORAGE_DRIVER === 's3' ? s3Presign('PUT', key) : `/api/v1/uploads/local/${id}?exp=${Math.floor(Date.now() / 1000) + 900}&sig=${sign(id + ':put')}`;
        return { ref: 'upload:' + id, uploadUrl, method: 'PUT', viewUrl: signedFileUrl('upload:' + id) };
    });
    r.put('/api/v1/uploads/local/:id', async (ctx) => {
        if (config.STORAGE_DRIVER === 's3')
            throw notFound();
        if (ctx.query.get('sig') !== sign(ctx.params.id + ':put') || Number(ctx.query.get('exp')) < Date.now() / 1000)
            throw new HttpError(403, 'Upload link expired', 'forbidden');
        const u = await one(db, 'select * from uploads where id = $1', [ctx.params.id]);
        if (!u)
            throw notFound();
        if (ctx.rawBody.length > u.size + 1024 || !ctx.rawBody.length)
            throw bad('File size does not match');
        if (config.STORAGE_DRIVER === 'db') {
            await db.query(`insert into upload_blobs(id, data) values ($1, decode($2, 'hex')) on conflict (id) do update set data = excluded.data`, [u.id, ctx.rawBody.toString('hex')]);
            return { ok: true };
        }
        const file = path.resolve(config.STORAGE_LOCAL_DIR, u.path);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, ctx.rawBody);
        return { ok: true };
    });
    r.get('/api/v1/files/:id', async (ctx) => {
        const id = ctx.params.id, exp = Number(ctx.query.get('exp'));
        if (ctx.query.get('sig') !== sign(id + ':' + exp) || exp < Date.now() / 1000)
            throw new HttpError(403, 'Link expired', 'forbidden');
        const u = await one(db, 'select * from uploads where id = $1', [id]);
        if (!u)
            throw notFound();
        if (config.STORAGE_DRIVER === 's3') {
            ctx.res.writeHead(302, { Location: s3Presign('GET', u.path, 3600) });
            ctx.res.end();
            return;
        }
        if (config.STORAGE_DRIVER === 'db') {
            const blob = await one(db, `select encode(data, 'base64') b64 from upload_blobs where id = $1`, [id]);
            if (!blob)
                throw notFound();
            const data = Buffer.from(String(blob.b64).replace(/\s/g, ''), 'base64');
            ctx.res.writeHead(200, { 'Content-Type': u.content_type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Length': String(data.length), ...dispo(ctx.query.get('name')) });
            ctx.res.end(data);
            return;
        }
        const file = path.resolve(config.STORAGE_LOCAL_DIR, u.path);
        if (!fs.existsSync(file))
            throw notFound();
        ctx.res.writeHead(200, { 'Content-Type': u.content_type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', ...dispo(ctx.query.get('name')) });
        fs.createReadStream(file).pipe(ctx.res);
    });
}
