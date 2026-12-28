import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../core/config.js';
import { db, many, one, tx } from '../core/db.js';
import { parse } from '../core/http.js';
import { bad, first, forbidden, HttpError, log, normPhone, notFound, prettyPhone, todayStr } from '../core/util.js';
import { quoteTotals } from '../domain.js';
import { readUpload, saveFile, signedFileUrl } from '../integrations/storage.js';
import { notify } from '../integrations/push.js';
import { audit, staff, userOf } from '../modules/auth.js';
import { createLead } from '../modules/crm.js';
import { createProject } from '../modules/ops.js';
import { staffState } from '../modules/state.js';
import { pushTask } from '../modules/tasks.js';
import { designProposal } from './agent.js';
import { checkClaudeKey, engine, py, SKILL_DIR } from './engine.js';
import { designFromMarks, FINISHES, library } from './layout.js';
export const COMPANY = 'Make My Space';
const WORK = () => path.resolve(config.PROPOSAL_WORK_DIR || path.join(os.homedir(), '.mms-work'));
const ms = (d) => d ? new Date(d).getTime() : null;
export const RATES_DEFAULT = { wardrobe: 1650, loft: 1200, glass: 350, gstPct: 18, board18: 200, board8: 120 };
export const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5'];
/** Rates and designer settings. ai = "Auto-read with Claude" is allowed; off unless the owner switches it on, so nothing is sent to Claude and no credits are used. */
export async function proposalRates(q = db) { return { ...RATES_DEFAULT, model: config.PROPOSAL_MODEL, ai: false, ...((await one(q, `select value from settings where key = 'proposal_rates'`))?.value || {}) }; }
const AI_OFF = 'Auto-read with Claude is switched off, so no AI credits are used. Mark the walls on the plan: the cabinets, drawings and quotation are made by the house rules.';
/** Health shows "off" while Claude is switched off (no call is made to Anthropic); the key is checked only when it is on. */
export async function syncClaudeStatus() {
    try {
        if ((await proposalRates()).ai)
            await checkClaudeKey(config.ANTHROPIC_API_KEY, config.ANTHROPIC_BASE_URL, config.PROPOSAL_MODEL);
        else
            engine.claude = 'off';
    }
    catch {
        engine.claude = 'off';
    }
}
const seeAll = (p) => p.perms.has('admin') || p.perms.has('ops');
const canCreate = (p) => ['crm', 'projects', 'edit', 'ops', 'admin'].some(k => p.perms.has(k));
const ev = (q, orderId, text, by) => q.query('insert into order_events(order_id, text, by_id) values ($1,$2,$3)', [orderId, text, by || null]);
const safeName = (s) => s.replace(/[^\w .-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Client';
async function nextCode(q) {
    await q.query(`select pg_advisory_xact_lock(hashtext('order-code'))`);
    const d = todayStr();
    const prefix = `MMS-${d.slice(2, 4)}${d.slice(5, 7)}-`;
    const last = await one(q, `select code from orders where code like $1 order by code desc limit 1`, [prefix + '%']);
    return prefix + String((last ? Number(last.code.slice(prefix.length)) : 0) + 1).padStart(4, '0');
}
/** Lead won → project: the project carries the order code. Called from the convert route. */
export async function linkProjectToOrder(q, leadId, projectId, by) {
    const o = await one(q, `select id, code from orders where lead_id = $1 order by id limit 1`, [leadId]);
    if (!o)
        return;
    await q.query('update projects set order_code = $2 where id = $1', [projectId, o.code]);
    await q.query('update orders set project_id = coalesce(project_id, $2), updated_at = now() where lead_id = $1', [leadId, projectId]);
    const code = (await one(q, 'select code from projects where id = $1', [projectId]))?.code;
    await ev(q, o.id, `Won: project ${code} started`, by);
}
/* ---------- quotation from the job ---------- */
const MOD = (c) => c.m === 'LC' ? `L corner ${c.w}` : c.m === 'BL' || c.m === 'BR' ? `blind corner ${c.w}` : `HW ${String(c.m).padStart(2, '0')} ${c.w}${c.glass ? ' glass' : ''}${c.open ? ' open' : ''}`;
export function quoteFromJob(job, rates) {
    const lines = [];
    const sq = (a, b) => Math.round(a * b / 92903.04 * 100) / 100; // mm x mm -> sq ft
    for (const r of job.rooms || []) {
        const body = Number(r.body || 2743), loft = Number((r.lofts || [762])[0] || 0);
        for (const run of r.runs || []) {
            // each L corner unit is counted once: on the wall that leads it (older jobs: wall A)
            const len = Number(run.wall) - 600 * (run.cabs || []).filter((c) => c.m === 'LC' && !(c.lead ?? run.name === 'A')).length;
            lines.push({ room: r.short || r.name, item: `Wardrobe, wall ${run.name}`, desc: (run.cabs || []).map(MOD).join(', '), size: `${run.wall} x ${body} mm`, qty: sq(len, body), unit: 'sqft', rate: rates.wardrobe });
            if (loft)
                lines.push({ room: r.short || r.name, item: `Loft, wall ${run.name}`, desc: 'Loft above the wardrobe with openable shutters', size: `${run.wall} x ${loft} mm`, qty: sq(len, loft), unit: 'sqft', rate: rates.loft });
            const gw = (run.cabs || []).filter((c) => c.glass).reduce((s, c) => s + Number(c.w), 0);
            if (gw && rates.glass)
                lines.push({ room: r.short || r.name, item: `Glass shutters, wall ${run.name}`, desc: 'Extra for glass shutters with profile', size: `${gw} x ${body} mm`, qty: sq(gw, body), unit: 'sqft', rate: rates.glass });
        }
    }
    const t = quoteTotals(lines, 0, rates.gstPct);
    return { lines, gstPct: rates.gstPct, subtotal: t.subtotal, total: t.total };
}
/* ---------- the runner: one design at a time, in the background ---------- */
let running = null;
async function setStep(vid, step) { await db.query('update order_versions set step = $2 where id = $1', [vid, step]); }
/** Run the next queued design. If one is already running, wait for it (and report true). */
export async function runNextVersion() {
    if (running) {
        await running;
        return true;
    }
    if (engine.state !== 'ready')
        return false;
    const v = await one(db, `update order_versions set status = 'running', started_at = now(), step = 'Starting', error = ''
                           where id = (select id from order_versions where status = 'queued' order by id limit 1 for update skip locked) returning *`);
    if (!v)
        return false;
    let release;
    running = new Promise(r => { release = r; });
    try {
        await designVersion(v);
    }
    catch (e) {
        const msg = String(e?.message || e).slice(0, 800);
        log.error('proposal failed', v.id, msg);
        await tx(async (q) => {
            await q.query(`update order_versions set status = 'failed', error = $2, step = '', finished_at = now() where id = $1`, [v.id, msg]);
            const o = (await one(q, `update orders set status = 'failed', updated_at = now() where id = $1 returning *`, [v.order_id]));
            await ev(q, o.id, `V${v.version} could not be made: ${msg}`);
            const admin = await one(q, `select id from users where role = 'admin' and active order by created_at limit 1`);
            const to = v.created_by || o.created_by || admin?.id;
            if (to)
                await pushTask(q, { title: `Proposal V${v.version} for ${o.client_name} (${o.code}) failed: check and retry`, assignee: to, assigner: admin?.id || to, deadline: todayStr(), priority: 'urgent' });
        });
    }
    finally {
        running = null;
        release();
    }
    return true;
}
/** The plan as page images (130 dpi), made once per order and kept with the uploads, for the wall-marking screen. */
async function planPages(o) {
    if (Array.isArray(o.plan_pages) && o.plan_pages.length)
        return o.plan_pages;
    if (engine.state !== 'ready')
        throw bad('The drawing tools are still starting on the server. Try again in a few minutes.');
    const dir = path.join(WORK(), o.code, 'plan');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    try {
        const plan = await readUpload(o.plan_ref);
        const ext = plan.contentType === 'application/pdf' ? '.pdf' : plan.contentType === 'image/png' ? '.png' : plan.contentType === 'image/webp' ? '.webp' : '.jpg';
        fs.writeFileSync(path.join(dir, 'plan' + ext), plan.data);
        const pr = await py('mms/tool.py', ['prep', path.join(dir, 'plan' + ext), path.join(dir, 'pages')], { cwd: dir, tmp: path.join(dir, 'tmp'), timeoutMs: 180000 });
        if (pr.code !== 0)
            throw bad('The floor plan could not be read. Upload it again as a PDF, JPG or PNG.');
        const pages = JSON.parse(pr.out.trim().split('\n').pop()).pages;
        const out = [];
        for (const p of pages)
            out.push({ page: p.page, w: p.w, h: p.h, vector: !!p.vector, ref: await saveFile(fs.readFileSync(path.join(dir, 'pages', `page-${p.page}.png`)), 'image/png', '.png', { type: 'user', id: o.created_by }) });
        await db.query('update orders set plan_pages = $2 where id = $1', [o.id, JSON.stringify(out)]);
        return out;
    }
    finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
async function designVersion(v) {
    const o = await one(db, 'select * from orders where id = $1', [v.order_id]);
    if (!o)
        throw new Error('order missing');
    if (!v.marks && !(await proposalRates()).ai)
        throw new Error(AI_OFF);
    if (!v.marks && !config.ANTHROPIC_API_KEY) {
        await db.query(`update order_versions set status = 'needs_key', step = '' where id = $1`, [v.id]);
        await db.query(`update orders set status = 'needs_key' where id = $1`, [o.id]);
        return;
    }
    const dir = path.join(WORK(), o.code, `v${v.version}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, 'tmp');
    // 1. the plan → page images + PDFs + texts
    await setStep(v.id, 'Preparing the floor plan');
    const plan = await readUpload(o.plan_ref);
    const ext = plan.contentType === 'application/pdf' ? '.pdf' : plan.contentType === 'image/png' ? '.png' : plan.contentType === 'image/webp' ? '.webp' : '.jpg';
    const planFile = path.join(dir, 'plan' + ext);
    fs.writeFileSync(planFile, plan.data);
    const pagesDir = path.join(dir, 'pages');
    const pr = await py('mms/tool.py', ['prep', planFile, pagesDir], { cwd: dir, tmp, timeoutMs: 180000 });
    if (pr.code !== 0)
        throw new Error('The floor plan could not be read: ' + pr.err.slice(-300));
    const pages = JSON.parse(pr.out.trim().split('\n').pop()).pages;
    const rates = await proposalRates();
    const outBase = path.join(dir, `${safeName(o.client_name)} wardrobe proposal V${v.version}`);
    let res;
    if (v.marks) {
        // 2a. marked walls: code designs by the house rules and the skill's script draws. No AI.
        await setStep(v.id, 'Designing the cabinets');
        const d = designFromMarks(v.marks, { client: o.client_name, project: `Wardrobes, ${o.client_name} residence${o.city ? ', ' + o.city : ''}`,
            pageSize: n => { const p = pages.find((x) => x.page === n); if (!p)
                throw new Error(`The plan has no page ${n}.`); return p; } });
        const full = JSON.parse(JSON.stringify(d.job));
        full.company = COMPANY;
        full.logo = path.join(SKILL_DIR, 'assets/mms_logo.png');
        for (const r of full.rooms)
            r.pdf = path.join(pagesDir, `page-${r.page}.pdf`);
        fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify(full));
        await setStep(v.id, 'Drawing the proposal');
        const r = await py('scripts/proposal.py', [path.join(dir, 'job.json'), outBase], { cwd: dir, tmp, timeoutMs: 240000 });
        const out = (r.out + '\n' + r.err).trim();
        if (r.code !== 0 || !fs.existsSync(outBase + '.pdf')) {
            const k = out.indexOf('REJECTED');
            throw new Error(k >= 0 ? 'The design broke a house rule: ' + out.slice(k + 9, k + 500).replace(/\n/g, '; ') : 'The drawing script failed: ' + out.slice(-300));
        }
        const nRooms = d.job.rooms.length, nWalls = d.walls.length;
        const cs = d.layout.flatMap(r => r.corners), nL = cs.filter(c => c.type === 'L').length, nB = cs.length - nL, hand = d.layout.reduce((n, r) => n + r.walls.filter(w => w.manual).length, 0);
        const extra = [cs.length ? `Corners: ${[nL ? `${nL} L corner unit${nL === 1 ? '' : 's'}` : '', nB ? `${nB} blind corner${nB === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')}.` : '', hand ? `Cabinets picked by hand on ${hand} wall${hand === 1 ? '' : 's'}.` : ''].filter(Boolean).join(' ');
        res = { job: d.job, walls: d.walls, pages: Number((out.match(/(\d+) pages(?![\s\S]*\d+ pages)/) || [])[1] || 0), turns: 0, tokens: { model: 'rules (no AI)' }, costUsd: 0,
            summary: `Designed from the marked walls by the house rules: ${nRooms} room${nRooms === 1 ? '' : 's'}, ${nWalls} wall${nWalls === 1 ? '' : 's'}, ${d.job.rooms[0].body} mm wardrobe + ${d.job.rooms[0].lofts[0]} mm loft.${extra ? ' ' + extra : ''}${d.notes.length ? '\n' + d.notes.join('\n') : ''}`,
            questions: ['Confirm every wall length and the ceiling height at site before cutting.', ...(o.form?.notes ? [`Team note to check against the design: ${o.form.notes}`] : [])] };
    }
    else {
        // 2. the design (Claude + the skill's scripts)
        const prev = v.version > 1 ? await one(db, `select version, job, summary from order_versions where order_id = $1 and version < $2 and status = 'ready' and job is not null order by version desc limit 1`, [o.id, v.version]) : null;
        const form = { ...o.form, client: o.client_name, city: o.city, address: o.address, board18: rates.board18, board8: rates.board8 };
        const r2 = await designProposal({ dir, pagesDir, pages, outBase, form, company: COMPANY, logo: path.join(SKILL_DIR, 'assets/mms_logo.png'),
            previous: prev ? { job: prev.job, summary: prev.summary, version: prev.version } : null, change: v.request, onStep: s => setStep(v.id, s), model: rates.model });
        res = { ...r2, tokens: { ...r2.tokens, model: rates.model } };
    }
    // 3. store the proposal and the quotation (DXF, material sheet and cutting layouts are made later, on request)
    const job = res.job; // as the designer wrote it (rooms point at plan pages, not server paths)
    const owner = { type: 'user', id: v.created_by || o.created_by };
    await setStep(v.id, 'Saving');
    const pdfRef = await saveFile(fs.readFileSync(outBase + '.pdf'), 'application/pdf', '.pdf', owner);
    const quote = quoteFromJob(job, rates);
    await tx(async (q) => {
        let quoteId = null;
        if (o.lead_id && quote.lines.length) {
            const rev = Number((await one(q, 'select coalesce(max(rev), -1) + 1 n from quotes where lead_id = $1', [o.lead_id])).n);
            await q.query(`update quotes set status = 'superseded' where lead_id = $1 and status in ('draft','sent')`, [o.lead_id]);
            quoteId = (await one(q, `insert into quotes(lead_id, rev, lines, discount, gst_pct, subtotal, total, notes, status, by_id) values ($1,$2,$3,0,$4,$5,$6,$7,'sent',$8) returning id`, [o.lead_id, rev, JSON.stringify(quote.lines), quote.gstPct, quote.subtotal, quote.total, `Order ${o.code} · wardrobe proposal V${v.version}. Sizes scaled from the floor plan; final price after site measurement.`, owner.id])).id;
            await q.query('update leads set value = $2 where id = $1', [o.lead_id, quote.total]);
            await q.query(`insert into lead_timeline(lead_id, text, auto) values ($1, $2, true)`, [o.lead_id, `Order ${o.code}: proposal V${v.version} ready · quotation R${rev}`]);
            const st = await one(q, 'select stage from leads where id = $1', [o.lead_id]);
            if (st && ['new', 'contacted', 'qualified', 'visit'].includes(st.stage))
                await q.query(`update leads set stage = 'proposal', stage_changed_at = now() where id = $1`, [o.lead_id]);
        }
        await q.query(`update order_versions set status = 'ready', step = '', job = $2, summary = $3, walls = $4, questions = $5, pdf_ref = $6, dxf_ref = $7, xlsx_ref = $8, layouts_ref = $9,
                   quote_id = $10, quote = $11, panel_cost = $12, turns = $13, tokens = $14, cost_usd = $15, finished_at = now() where id = $1`, [v.id, JSON.stringify(job), res.summary, JSON.stringify(res.walls), JSON.stringify(res.questions), pdfRef, null, null, null, quoteId, JSON.stringify(quote), null, res.turns, JSON.stringify(res.tokens), res.costUsd]);
        await q.query(`update orders set status = 'ready', current_version = greatest(current_version, $2), updated_at = now() where id = $1`, [o.id, v.version]);
        await ev(q, o.id, `Proposal V${v.version} ready: ${res.pages} pages, quotation ₹${Math.round(quote.total).toLocaleString('en-IN')} incl. GST`);
        const to = v.created_by || o.created_by;
        if (to) {
            await pushTask(q, { title: `Review proposal V${v.version} for ${o.client_name} (${o.code}) and send it`, assignee: to, assigner: to, deadline: todayStr(), priority: 'normal', notify: false });
            await notify(q, { users: [to] }, { title: `Proposal V${v.version} ready · ${o.code}`, body: `${o.client_name}: drawings and quotation are ready`, data: { kind: 'order', id: o.code } });
        }
    });
    fs.rmSync(tmp, { recursive: true, force: true });
}
const extraRuns = new Map();
async function setExtra(vid, what, val) {
    await db.query(val === null ? `update order_versions set extras = extras - $2 where id = $1` : `update order_versions set extras = jsonb_set(extras, $3, to_jsonb($2::text)) where id = $1`, val === null ? [vid, what] : [vid, val, `{${what}}`]);
}
export async function generateExtra(v, o, what) {
    const dir = path.join(WORK(), o.code, `v${v.version}`, `extra-${what}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, 'tmp');
    try {
        const plan = await readUpload(o.plan_ref);
        const ext = plan.contentType === 'application/pdf' ? '.pdf' : plan.contentType === 'image/png' ? '.png' : plan.contentType === 'image/webp' ? '.webp' : '.jpg';
        const planFile = path.join(dir, 'plan' + ext);
        fs.writeFileSync(planFile, plan.data);
        const pagesDir = path.join(dir, 'pages');
        const pr = await py('mms/tool.py', ['prep', planFile, pagesDir], { cwd: dir, tmp, timeoutMs: 180000 });
        if (pr.code !== 0)
            throw new Error('the floor plan could not be read');
        const job = JSON.parse(JSON.stringify(v.job));
        job.company = COMPANY;
        job.logo = path.join(SKILL_DIR, 'assets/mms_logo.png');
        for (const r of job.rooms || [])
            r.pdf = path.join(pagesDir, `page-${r.page ?? 1}.pdf`);
        const jf = path.join(dir, 'job.json');
        fs.writeFileSync(jf, JSON.stringify(job));
        const owner = { type: 'user', id: v.created_by || o.created_by };
        const base = `${safeName(o.client_name)}`;
        if (what === 'dxf') {
            const out = path.join(dir, `${base} wardrobe proposal V${v.version}`);
            const r = await py('scripts/proposal.py', [jf, out], { cwd: dir, tmp, timeoutMs: 240000 });
            if (!fs.existsSync(out + '.dxf'))
                throw new Error((r.err || r.out).slice(-300) || 'no DXF made');
            const ref = await saveFile(fs.readFileSync(out + '.dxf'), 'application/dxf', '.dxf', owner);
            await db.query(`update order_versions set dxf_ref = $2, extras = extras - 'dxf' where id = $1`, [v.id, ref]);
            await ev(db, o.id, `DXF for V${v.version} made`);
        }
        else {
            const rates = await proposalRates();
            const out = path.join(dir, `${base} materials V${v.version}`);
            const r = await py('scripts/materials.py', [jf, out], { cwd: dir, tmp, timeoutMs: 900000, env: { NEST_SECONDS: process.env.PROPOSAL_NEST_SECONDS || '15' } });
            if (!fs.existsSync(out + '.xlsx'))
                throw new Error((r.err || r.out).slice(-300) || 'no material sheet made');
            let panelCost = null;
            const m = r.out.match(/no overlaps (\{[^}]*\})/);
            if (m) {
                try {
                    const cnt = JSON.parse(m[1].replace(/'/g, '"'));
                    panelCost = Object.entries(cnt).reduce((s, [k, n]) => s + n * 32 * (k === 'B' ? rates.board8 : rates.board18), 0);
                }
                catch { /* no cost */ }
            }
            const x = await saveFile(fs.readFileSync(out + '.xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx', owner);
            const l = fs.existsSync(out + ' layouts.pdf') ? await saveFile(fs.readFileSync(out + ' layouts.pdf'), 'application/pdf', '.pdf', owner) : null;
            await db.query(`update order_versions set xlsx_ref = $2, layouts_ref = $3, panel_cost = $4, extras = extras - 'materials' where id = $1`, [v.id, x, l, panelCost]);
            await ev(db, o.id, `Material sheet and cutting layouts for V${v.version} made`);
        }
    }
    catch (e) {
        log.warn('order extra failed', o.code, what, e?.message);
        await setExtra(v.id, what, 'failed: ' + String(e?.message || e).slice(0, 300));
    }
    finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
let timer = null;
export async function startOrderRunner() {
    // a restart in the middle of a design: start that design again; a key added since: run the waiting ones
    await db.query(`update order_versions set status = 'queued', step = '' where status = 'running'`);
    await db.query(`update order_versions set extras = '{}'::jsonb where extras::text like '%running%'`);
    if (config.ANTHROPIC_API_KEY && (await proposalRates()).ai)
        await db.query(`update order_versions set status = 'queued' where status = 'needs_key'`);
    const tick = async () => { try {
        while (await runNextVersion()) { /* next */ }
    }
    catch (e) {
        log.error('order runner', e?.message);
    } timer = setTimeout(tick, 5000); };
    timer = setTimeout(tick, 3000);
}
export function stopOrderRunner() { if (timer)
    clearTimeout(timer); }
/* ---------- reading ---------- */
const FILE = (ref, name) => ref ? signedFileUrl(ref, 3600 * 24, name) : null;
function versionOut(v, o, p) {
    const base = `${o.code} ${safeName(o.client_name)} V${v.version}`;
    return { id: Number(v.id), version: v.version, status: v.status, step: v.step, request: v.request, summary: v.summary, walls: v.walls, questions: v.questions, error: v.error,
        marked: !!v.marks, extras: v.extras || {}, files: { pdf: FILE(v.pdf_ref, `${base} proposal.pdf`), dxf: FILE(v.dxf_ref, `${base}.dxf`), xlsx: p.perms.has('money') ? FILE(v.xlsx_ref, `${base} materials.xlsx`) : null, layouts: FILE(v.layouts_ref, `${base} cutting layouts.pdf`) },
        quote: p.perms.has('money') ? v.quote : null, quoteId: v.quote_id, panelCost: p.perms.has('admin') && v.panel_cost !== null ? Number(v.panel_cost) : null,
        costUsd: p.perms.has('admin') ? Number(v.cost_usd) : null, tokens: p.perms.has('admin') ? v.tokens : null, turns: v.turns, by: v.created_by, at: ms(v.created_at), started: ms(v.started_at), finished: ms(v.finished_at) };
}
/** Short list for the app state (Orders screen). */
export async function loadOrders(q, p) {
    const rows = await many(q, `select o.id, o.code, o.client_name, o.phone, o.city, o.status, o.current_version, o.lead_id, o.project_id, o.created_by, o.created_at, o.updated_at,
      l.stage lead_stage, pr.code project_code, v.status v_status, v.step v_step, v.version v_version, (v.quote->>'total')::numeric v_total,
      pr.feedback_rating, (select json_build_object('n', count(*), 'made', count(*) filter (where i.production_done or i.stage in ('dispatch','install','handover','closed')),
        'delivered', count(*) filter (where i.delivered), 'fitted', count(*) filter (where i.install_done)) from items i where i.project_id = o.project_id) its,
      (select count(*) from service_requests sr where sr.project_id = o.project_id and sr.status <> 'closed') open_tickets
    from orders o left join leads l on l.id = o.lead_id left join projects pr on pr.id = o.project_id
    left join lateral (select status, step, version, quote from order_versions where order_id = o.id order by version desc limit 1) v on true
    ${seeAll(p) ? '' : 'where o.created_by = $1 or l.owner_id = $1'} order by o.created_at desc limit 500`, seeAll(p) ? [] : [p.user.id]);
    return rows.map(r => ({ id: Number(r.id), code: r.code, client: r.client_name, phone: r.phone ? prettyPhone(r.phone) : '', city: r.city, status: r.status, version: r.current_version,
        latest: r.v_version ? { version: r.v_version, status: r.v_status, step: r.v_step } : null, total: p.perms.has('money') && r.v_total !== null ? Number(r.v_total) : null,
        leadId: r.lead_id, leadStage: r.lead_stage, projectId: r.project_id, projectCode: r.project_code, items: r.its || null, openTickets: Number(r.open_tickets || 0), rating: r.feedback_rating || null, by: r.created_by, at: ms(r.created_at), updated: ms(r.updated_at) }));
}
async function orderFor(q, p, code) {
    const o = await one(q, `select o.*, l.owner_id lead_owner from orders o left join leads l on l.id = o.lead_id where o.code = $1 or o.id::text = $1`, [code]);
    if (!o)
        throw notFound('Order not found');
    if (!seeAll(p) && o.created_by !== p.user.id && o.lead_owner !== p.user.id)
        throw forbidden('This order belongs to someone else.');
    return o;
}
async function orderDetail(q, p, code) {
    const o = await orderFor(q, p, code);
    const [vs, evs, lead, project] = await Promise.all([
        many(q, 'select * from order_versions where order_id = $1 order by version desc', [o.id]),
        many(q, 'select text, by_id, created_at from order_events where order_id = $1 order by id', [o.id]),
        o.lead_id ? one(q, 'select id, name, stage, owner_id, value from leads where id = $1', [o.lead_id]) : null,
        o.project_id ? one(q, `select p.id, p.code, p.target, p.address, p.pm_id, p.site_ready, p.feedback_rating, p.feedback_comment, p.feedback_at, s.status survey_status, s.scheduled_at survey_at
                           from projects p left join surveys s on s.project_id = p.id where p.id = $1`, [o.project_id]) : null
    ]);
    const journey = project ? await projectJourney(q, project.id) : null;
    return { id: Number(o.id), code: o.code, client: o.client_name, phone: o.phone ? prettyPhone(o.phone) : '', city: o.city, address: o.address, form: o.form, status: o.status,
        plan: { url: FILE(o.plan_ref, `${o.code} floor plan${path.extname(o.plan_name || '') || ''}`), name: o.plan_name }, by: o.created_by, at: ms(o.created_at),
        lead: lead ? { id: lead.id, name: lead.name, stage: lead.stage, owner: lead.owner_id, value: p.perms.has('money') ? Number(lead.value || 0) : null } : null,
        project: project ? { id: project.id, code: project.code, target: project.target, address: project.address, pm: project.pm_id, siteReady: project.site_ready, survey: { status: project.survey_status, at: ms(project.survey_at) },
            feedback: project.feedback_rating ? { rating: project.feedback_rating, comment: project.feedback_comment || '', at: ms(project.feedback_at) } : null } : null,
        journey,
        versions: vs.map(v => versionOut(v, o, p)), events: evs.map(e => ({ t: ms(e.created_at), text: e.text, by: e.by_id })),
        engine: { state: engine.state, key: !!config.ANTHROPIC_API_KEY, ai: (await proposalRates(q)).ai, note: engine.note || null } };
}
/** Everything after "won" for the job file: items through production, packing, dispatch, fitting; open tasks; complaints. */
async function projectJourney(q, pid) {
    const [items, tasks, tickets] = await Promise.all([
        many(q, `select i.id, i.code, i.room_name, i.type, i.wall, i.stage, i.target, i.installer_id, i.production_steps, i.production_done, i.prod_pi_no, i.prod_pi, i.hw_received, i.po,
        i.dispatch_vehicle, i.dispatch_date, i.delivered, i.install_done, i.signed_off, i.installed_at,
        (select count(*) from item_boxes b where b.item_id = i.id) boxes, (select count(*) from item_boxes b where b.item_id = i.id and b.got) boxes_got,
        (select count(*) from snags s where s.item_id = i.id and s.status <> 'fixed') snags,
        (select json_build_object('rev', 'R' || (count(*) over () - 1), 'url', d.url, 'approved', d.approved_at is not null) from documents d where d.item_id = i.id and d.kind = 'drawing' order by d.id desc limit 1) drawing
      from items i where i.project_id = $1 order by i.room_code, i.code`, [pid]),
        many(q, `select id, title, assignee_id, deadline, status from tasks where project_id = $1 and status not in ('done','missed') order by deadline, id limit 30`, [pid]),
        many(q, `select id, ticket_no, category, priority, status, text, created_at, closed_at, rating, assignee_id from service_requests where project_id = $1 order by id desc`, [pid])
    ]);
    const today = todayStr();
    return {
        items: items.map(i => ({ id: i.id, code: i.code, room: i.room_name, type: i.type, wall: i.wall, stage: i.stage, target: i.target, installer: i.installer_id,
            steps: Object.keys(i.production_steps || {}).length, productionDone: !!i.production_done, pi: i.prod_pi_no || (i.prod_pi ? 'yes' : ''), hwReceived: !!i.hw_received,
            boxes: Number(i.boxes), boxesGot: Number(i.boxes_got), dispatch: i.dispatch_vehicle || i.dispatch_date ? { vehicle: i.dispatch_vehicle || '', date: i.dispatch_date } : null, delivered: !!i.delivered,
            installDone: !!i.install_done, signedOff: !!i.signed_off, installedAt: ms(i.installed_at), snags: Number(i.snags),
            drawing: i.drawing ? { url: signedFileUrl(i.drawing.url), approved: i.drawing.approved } : null })),
        tasks: { open: tasks.length, overdue: tasks.filter(t => t.deadline < today).length, list: tasks.slice(0, 8).map(t => ({ id: t.id, title: t.title, assignee: t.assignee_id, deadline: t.deadline, status: t.status })) },
        tickets: tickets.map(t => ({ id: t.id, no: t.ticket_no, category: t.category, priority: t.priority, status: t.status, text: t.text, at: ms(t.created_at), closedAt: ms(t.closed_at), rating: t.rating, assignee: t.assignee_id }))
    };
}
/** The proposal's walls → the project's scope of work (one wardrobe per wall), so production starts from the design. */
export function scopeFromJob(job, quote) {
    const lines = [];
    const priceOf = (room, wall) => (quote?.lines || []).filter((l) => l.room === room && String(l.item).endsWith('wall ' + wall)).reduce((s, l) => s + l.qty * l.rate, 0);
    for (const r of job?.rooms || [])
        for (const run of r.runs || []) {
            const room = String(r.name || r.short || 'Room').slice(0, 60);
            const cabs = (run.cabs || []).map((c) => c.m === 'LC' ? `L ${c.w}` : `${c.m}/${c.w}${c.glass ? 'G' : ''}`).join(' ');
            lines.push({ room: room.length >= 2 ? room : room + ' room', type: 'WR', desc: `Wall ${run.name}: ${cabs}`.slice(0, 200), size: `${run.wall} x ${r.body || 2743}${(r.lofts || [])[0] ? ' + ' + r.lofts[0] : ''}`.slice(0, 80),
                value: Math.round(priceOf(r.short || r.name, run.name)), source: 'quote' });
        }
    return lines.slice(0, 40);
}
/* ---------- routes ---------- */
const Pt = z.tuple([z.number().min(0).max(20000), z.number().min(0).max(20000)]);
const SideZ = z.enum(['L', 'R']);
/** one hand-picked cabinet: a library module by its code (1 to 62), or a corner unit */
const CabZ = z.object({ m: z.union([z.number().int().min(1).max(62), z.enum(['LC', 'BL', 'BR'])]), w: z.coerce.number().int().min(300).max(1300), glass: z.boolean().optional(), open: z.boolean().optional(),
    hinge: SideZ.optional(), door: z.coerce.number().int().min(300).max(700).optional(), corner: SideZ.optional() });
const WallNo = z.number().int().min(0).max(3);
const MarksZ = z.object({
    ceiling: z.coerce.number().min(2400, 'Ceiling height must be at least 2400 mm.').max(4000),
    body: z.coerce.number().int().optional(),
    rooms: z.array(z.object({
        name: z.string().trim().min(2, 'Name every room.').max(40), page: z.number().int().min(1).max(12), finish: z.enum(FINISHES).default('walnut'), style: z.enum(['balanced', 'hanging', 'storage']).default('balanced'),
        walls: z.array(z.object({ p1: Pt, p2: Pt, inside: Pt, length: z.coerce.number().min(400, 'A wall must be at least 400 mm.').max(9000), open1: z.boolean().default(false), open2: z.boolean().default(false),
            cabs: z.array(CabZ).max(14).optional(), fill: z.tuple([z.coerce.number().int().min(0).max(200), z.coerce.number().int().min(0).max(200)]).optional() })).min(1, 'Mark at least one wall in every room.').max(4),
        masks: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).max(12).default([]),
        corners: z.array(z.object({ walls: z.tuple([WallNo, WallNo]), type: z.enum(['L', 'blind']), blind: WallNo.optional(), w: z.coerce.number().int().optional(), door: z.coerce.number().int().optional() })).max(6).default([]),
        trays: z.coerce.number().int().min(0).max(12).optional()
    })).min(1, 'Mark at least one wall.').max(10)
});
const FormZ = z.object({
    client: z.string().trim().min(2, 'Enter the client name.').max(80),
    phone: z.string().trim().max(20).default(''),
    city: z.string().trim().max(60).default(''),
    address: z.string().trim().max(300).default(''),
    source: z.enum(['walkin', 'field', 'online']).default('walkin'),
    ceiling: z.string().trim().max(40).default(''),
    rooms: z.string().trim().max(300).default(''),
    finishes: z.string().trim().max(300).default(''),
    notes: z.string().trim().max(2000).default(''),
    mode: z.enum(['ai', 'mark']).default('mark'),
    planRef: z.string().regex(/^upload:[\w-]+\.(pdf|jpg|png|webp)$/, 'Upload the floor plan first.'),
    planName: z.string().max(200).default('')
});
export function orderRoutes(r) {
    const done = async (ctx, extra = {}) => ({ ok: true, ...extra, state: await staffState(userOf(ctx)) });
    r.get('/api/v1/orders', staff(), async (ctx) => ({ orders: await loadOrders(db, userOf(ctx)) }));
    r.get('/api/v1/orders/:code', staff(), async (ctx) => ({ order: await orderDetail(db, userOf(ctx), ctx.params.code) }));
    r.post('/api/v1/orders', staff(), async (ctx) => {
        const p = userOf(ctx);
        if (!canCreate(p))
            throw forbidden();
        const b = parse(FormZ, ctx.body);
        if (b.mode === 'ai' && !(await proposalRates()).ai)
            throw bad(AI_OFF);
        const phone = b.phone ? normPhone(b.phone) : '';
        if (b.phone && !phone)
            throw bad('Enter a 10-digit mobile number, or leave it empty.');
        const up = await one(db, 'select owner_id from uploads where id = $1', [b.planRef.slice(7)]);
        if (!up)
            throw bad('Upload the floor plan again.');
        const out = await tx(async (q) => {
            await q.query('select pg_advisory_xact_lock(hashtext($1))', ['order:' + b.planRef]);
            const same = await one(q, 'select code from orders where plan_ref = $1', [b.planRef]);
            if (same)
                throw new HttpError(409, `This floor plan is already order ${same.code}.`, 'duplicate_recent', { code: same.code });
            const code = await nextCode(q);
            let leadId = null;
            if (phone) {
                const l = await one(q, `select id, order_code from leads where phone = $1 order by created_at desc limit 1`, [phone]);
                if (l)
                    leadId = l.id;
                else if (p.perms.has('crm') || p.perms.has('admin'))
                    leadId = (await createLead(q, p, { name: b.client, phone, source: b.source, interest: 'Wardrobes', area: b.city, owner: p.user.role === 'sales' ? p.user.id : undefined }, { task: false })).id;
                else
                    leadId = (await createLead(q, null, { name: b.client, phone, source: b.source, interest: 'Wardrobes', area: b.city }, { task: true })).id;
                await q.query(`update leads set order_code = coalesce(order_code, $2) where id = $1`, [leadId, code]);
                await q.query(`insert into lead_timeline(lead_id, text, auto) values ($1, $2, true)`, [leadId, `Order ${code} created: floor plan uploaded by ${p.user.name}, wardrobe proposal being designed`]);
            }
            const form = { ceiling: b.ceiling, rooms: b.rooms, finishes: b.finishes, notes: b.notes, source: b.source };
            const o = (await one(q, `insert into orders(code, client_name, phone, city, address, lead_id, created_by, form, plan_ref, plan_name, status, current_version)
                               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0) returning id`, [code, b.client, phone, b.city, b.address, leadId, p.user.id, JSON.stringify(form), b.planRef, b.planName, b.mode === 'mark' ? 'marking' : 'designing']));
            if (b.mode === 'ai')
                await q.query(`insert into order_versions(order_id, version, status, created_by) values ($1, 1, 'queued', $2)`, [o.id, p.user.id]);
            await ev(q, o.id, `Order created with floor plan ${b.planName || ''}`.trim(), p.user.id);
            await audit(q, p, 'order.create', `Order ${code} for ${b.client}`, 'order', code);
            return { code };
        });
        setTimeout(() => void runNextVersion(), 50);
        return done(ctx, out);
    });
    /* a new version: what to change (or a retry of a failed one) */
    r.post('/api/v1/orders/:code/versions', staff(), async (ctx) => {
        const p = userOf(ctx);
        const b = parse(z.object({ request: z.string().trim().max(2000).default(''), retry: z.boolean().default(false), auto: z.boolean().default(false), marks: MarksZ.optional() }), ctx.body);
        const ai = (await proposalRates()).ai;
        if (!b.marks && !b.retry && (b.request || b.auto) && !ai)
            throw bad(AI_OFF);
        if (b.marks) { // check the marked walls now, so a wrong length is reported on the marking screen and not as a failed version
            const o0 = await orderFor(db, p, ctx.params.code);
            const pages = await planPages(o0);
            try {
                designFromMarks(b.marks, { client: o0.client_name, project: '', pageSize: n => { const pg = pages.find(x => x.page === n); if (!pg)
                        throw new Error(`The plan has no page ${n}.`); return pg; } });
            }
            catch (e) {
                throw bad(e.message);
            }
        }
        const out = await tx(async (q) => {
            const o = await orderFor(q, p, ctx.params.code);
            await q.query('select id from orders where id = $1 for update', [o.id]);
            if (await one(q, `select 1 from order_versions where order_id = $1 and status in ('queued','running')`, [o.id]))
                throw bad('A version is being designed already. Wait for it to finish.');
            const lastV = await one(q, 'select version, status, marks is not null marked from order_versions where order_id = $1 order by version desc limit 1', [o.id]);
            if (b.marks && lastV?.status === 'failed') { // a failed version made nothing: the corrected walls take its number
                await q.query(`update order_versions set status = 'queued', error = '', step = '', request = '', marks = $3, created_by = $4, created_at = now() where order_id = $1 and version = $2`, [o.id, lastV.version, JSON.stringify(b.marks), p.user.id]);
                await q.query(`update orders set status = 'designing', updated_at = now() where id = $1`, [o.id]);
                await ev(q, o.id, `V${lastV.version}: walls marked again by ${p.user.name}`, p.user.id);
                return { version: lastV.version };
            }
            if (b.retry && lastV && ['failed', 'needs_key'].includes(lastV.status)) {
                if (!lastV.marked && !ai)
                    throw bad(AI_OFF);
                await q.query(`update order_versions set status = 'queued', error = '', step = '' where order_id = $1 and version = $2`, [o.id, lastV.version]);
                await q.query(`update orders set status = 'designing', updated_at = now() where id = $1`, [o.id]);
                await ev(q, o.id, `V${lastV.version} started again`, p.user.id);
                return { version: lastV.version };
            }
            if (!b.request && !b.marks && !(b.auto && !lastV))
                throw bad('Write what should change in the next version.');
            const n = (lastV?.version || 0) + 1;
            await q.query(`insert into order_versions(order_id, version, status, request, created_by, marks) values ($1,$2,'queued',$3,$4,$5)`, [o.id, n, b.request, p.user.id, b.marks ? JSON.stringify(b.marks) : null]);
            await q.query(`update orders set status = 'designing', updated_at = now() where id = $1`, [o.id]);
            await ev(q, o.id, b.marks ? `V${n}: walls marked by ${p.user.name} (${b.marks.rooms.length} room${b.marks.rooms.length === 1 ? '' : 's'})` : b.request ? `V${n} asked: ${b.request}` : `V${n}: auto-read with Claude asked`, p.user.id);
            return { version: n };
        });
        setTimeout(() => void runNextVersion(), 50);
        return done(ctx, out);
    });
    /* what the house rules make of the marked walls, without drawing anything: corners found, cabinets and fillers per wall, and anything that breaks a rule.
       The marking screen shows this so the team can change cabinets by code before the proposal is drawn. */
    r.post('/api/v1/orders/:code/layout', staff(), async (ctx) => {
        const p = userOf(ctx);
        const b = parse(z.object({ marks: MarksZ }), ctx.body);
        const o = await orderFor(db, p, ctx.params.code);
        const pages = await planPages(o);
        try {
            const d = designFromMarks(b.marks, { client: o.client_name, project: '', pageSize: n => { const pg = pages.find(x => x.page === n); if (!pg)
                    throw new Error(`The plan has no page ${n}.`); return pg; } }, { preview: true });
            return { rooms: d.layout, notes: d.notes, problems: d.problems };
        }
        catch (e) {
            throw bad(e.message);
        }
    });
    /* the wardrobe library: every internal module by code, what is inside, where it may be used, and its drawing */
    r.get('/api/v1/wardrobe-library', staff(), async () => ({ library: library() }));
    /* the plan as page images for the wall-marking screen, with the last marks to start from */
    r.get('/api/v1/orders/:code/plan', staff(), async (ctx) => {
        const p = userOf(ctx);
        const o = await orderFor(db, p, ctx.params.code);
        const pages = await planPages(o);
        const last = await one(db, 'select marks from order_versions where order_id = $1 and marks is not null order by version desc limit 1', [o.id]);
        return { pages: pages.map(x => ({ page: x.page, w: x.w, h: x.h, url: signedFileUrl(x.ref, 3600 * 12) })), marks: last?.marks || null, ceiling: o.form?.ceiling || '', finishes: FINISHES, client: o.client_name };
    });
    /* make the DXF, or the material sheet + cutting layouts, for a ready version */
    r.post('/api/v1/orders/:code/versions/:v/generate', staff(), async (ctx) => {
        const p = userOf(ctx);
        const b = parse(z.object({ what: z.enum(['dxf', 'materials']) }), ctx.body);
        const o = await orderFor(db, p, ctx.params.code);
        const v = await one(db, 'select * from order_versions where order_id = $1 and version = $2', [o.id, Number(ctx.params.v)]);
        if (!v || v.status !== 'ready' || !v.job)
            throw bad('This version has no finished design yet.');
        if (engine.state !== 'ready')
            throw bad('The drawing tools are still starting on the server. Try again in a few minutes.');
        const key = `${v.id}:${b.what}`;
        if (!extraRuns.has(key) && !(b.what === 'dxf' ? v.dxf_ref : v.xlsx_ref)) {
            await setExtra(v.id, b.what, 'running');
            await ev(db, o.id, `${b.what === 'dxf' ? 'DXF' : 'Material sheet and cutting layouts'} for V${v.version} asked by ${p.user.name}`, p.user.id);
            const run = generateExtra(v, o, b.what).finally(() => extraRuns.delete(key));
            extraRuns.set(key, run);
            if (config.NODE_ENV === 'test')
                await run;
        }
        return { ok: true, order: await orderDetail(db, p, ctx.params.code) };
    });
    r.post('/api/v1/orders/:code/notes', staff(), async (ctx) => {
        const p = userOf(ctx);
        const b = parse(z.object({ text: z.string().trim().min(1).max(1000) }), ctx.body);
        await tx(async (q) => { const o = await orderFor(q, p, ctx.params.code); await ev(q, o.id, `Note · ${b.text}`, p.user.id); });
        return { ok: true, order: await orderDetail(db, p, ctx.params.code) };
    });
    /* won: start the project from the order, scope taken from the latest ready proposal */
    r.post('/api/v1/orders/:code/start-project', staff(), async (ctx) => {
        const p = userOf(ctx);
        if (!p.perms.has('edit') && !p.perms.has('crm') && !p.perms.has('assign'))
            throw forbidden();
        const b = parse(z.object({ pm: z.string().min(1, 'Choose the project coordinator.'), target: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), surveyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            advance: z.boolean().default(false), address: z.string().trim().min(2, 'Enter the site address.').max(300) }), ctx.body);
        const out = await tx(async (q) => {
            const o = await orderFor(q, p, ctx.params.code);
            await q.query('select id from orders where id = $1 for update', [o.id]);
            if (o.project_id)
                throw bad('This order already has a project.');
            if (!o.lead_id)
                throw bad('This order has no lead (no mobile number). Add the client as a lead first.');
            const v = await one(q, `select job, quote from order_versions where order_id = $1 and status = 'ready' and job is not null order by version desc limit 1`, [o.id]);
            if (!v)
                throw bad('There is no finished proposal yet.');
            const scope = scopeFromJob(v.job, v.quote);
            if (!scope.length)
                throw bad('The proposal has no walls to make.');
            const l = (await one(q, 'select * from leads where id = $1 for update', [o.lead_id]));
            if (await one(q, 'select 1 from projects where lead_id = $1', [l.id]))
                throw bad('This lead already has a project.');
            const value = Number(v.quote?.total || l.value || 0);
            if (l.stage !== 'won') {
                await q.query(`update leads set stage = 'won', stage_changed_at = now(), value = $2 where id = $1`, [l.id, value]);
                await q.query(`insert into lead_timeline(lead_id, text, auto) values ($1, $2, true)`, [l.id, `Won from order ${o.code} by ${p.user.name}`]);
            }
            const pr = await createProject(q, p, { leadId: l.id, customer: o.client_name, phone: l.phone, address: b.address, value, pm: b.pm, target: b.target, surveyDate: b.surveyDate, advance: b.advance, scope });
            await q.query(`update quotes set project_id = $2 where lead_id = $1 and project_id is null`, [l.id, pr.id]);
            if (o.address !== b.address)
                await q.query('update orders set address = $2 where id = $1', [o.id, b.address]);
            await linkProjectToOrder(q, l.id, pr.id, p.user.id);
            await q.query(`insert into lead_timeline(lead_id, text, auto) values ($1, $2, true)`, [l.id, `Project ${pr.code} started from order ${o.code}`]);
            return pr;
        });
        return { ok: true, ...out, order: await orderDetail(db, p, ctx.params.code), state: await staffState(p) };
    });
    /* a link to the proposal PDF for the client (WhatsApp, email), valid 30 days */
    r.post('/api/v1/orders/:code/versions/:v/share', staff(), async (ctx) => {
        const p = userOf(ctx);
        const o = await orderFor(db, p, ctx.params.code);
        const v = await one(db, 'select * from order_versions where order_id = $1 and version = $2', [o.id, Number(ctx.params.v)]);
        if (!v?.pdf_ref)
            throw bad('This version has no proposal yet.');
        await ev(db, o.id, `Share link for V${v.version} made by ${p.user.name}`, p.user.id);
        return { url: config.APP_BASE_URL.replace(/\/$/, '') + signedFileUrl(v.pdf_ref, 30 * 86400, `${COMPANY} wardrobe proposal ${o.code} V${v.version}.pdf`), firstName: first(o.client_name) };
    });
    r.get('/api/v1/settings/proposal-rates', staff(), async () => ({ rates: await proposalRates() }));
    r.put('/api/v1/settings/proposal-rates', staff('admin'), async (ctx) => {
        const n = z.coerce.number().min(0).max(1e6);
        const b = parse(z.object({ wardrobe: n, loft: n, glass: n, gstPct: z.coerce.number().min(0).max(28), board18: n, board8: n, model: z.enum(MODELS), ai: z.boolean() }).partial(), ctx.body);
        const before = await proposalRates(), rates = { ...before, ...b };
        await db.query(`insert into settings(key, value) values ('proposal_rates', $1) on conflict (key) do update set value = excluded.value`, [JSON.stringify(rates)]);
        await audit(db, userOf(ctx), 'settings', before.ai !== rates.ai ? `Auto-read with Claude switched ${rates.ai ? 'on' : 'off'}` : 'Proposal rates changed', 'settings', 'proposal_rates', rates);
        if (before.ai !== rates.ai) {
            if (config.NODE_ENV === 'test')
                engine.claude = rates.ai ? engine.claude : 'off';
            else
                void syncClaudeStatus();
            if (rates.ai && config.ANTHROPIC_API_KEY)
                await db.query(`update order_versions set status = 'queued' where status = 'needs_key'`);
        }
        return { ok: true, rates };
    });
}
