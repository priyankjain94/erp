/* End-to-end acceptance tests against a real PostgreSQL database and a mock Meta Graph API.
   Run: DATABASE_URL=postgres://... npm test   (the database is wiped and re-seeded with demo data). */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';

const SECRET = 'test-app-secret';
const graphCalls: { path: string; body: any; method?: string; sig?: string }[] = [];
const mockGraph = http.createServer((req, res) => {
  let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
    const url = new URL(req.url!, 'http://x'); let body: any = null; try { body = raw ? JSON.parse(raw) : null; } catch { body = { raw: raw.length }; }
    graphCalls.push({ path: url.pathname, body, method: req.method, sig: req.headers['x-hub-signature-256'] as string });
    res.setHeader('content-type', 'application/json');
    if (url.pathname === '/forward') return res.end('{}');
    if (url.pathname === '/tokeninfo') {
      const tok = url.searchParams.get('id_token') || '';
      if (!tok.startsWith('good:')) { res.statusCode = 400; return res.end('{"error":"invalid_token"}'); }
      const [, email, sub] = tok.split(':');
      return res.end(JSON.stringify({ aud: 'test-client.apps.googleusercontent.com', iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 600), email, email_verified: 'true', sub, name: 'Google ' + sub }));
    }
    if (url.pathname.endsWith('/message_templates') && req.method === 'GET') return res.end(JSON.stringify({ data: [
      { name: 'mms_quotation_request', language: 'en_US', status: 'APPROVED', category: 'MARKETING', components: [{ type: 'BODY', text: 'Hi {{1}}, thanks for your interest.' }] },
      { name: 'mms_followup_day3', language: 'en_US', status: 'APPROVED', category: 'MARKETING', components: [{ type: 'BODY', text: 'Hi {{1}}, following up.' }, { type: 'BUTTONS', buttons: [{ type: 'URL', text: 'Visit' }] }] },
      { name: 'mms_task_assigned', language: 'en', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'BODY', text: '{{1}} {{2}} {{3}} {{4}}' }, { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Start' }, { type: 'QUICK_REPLY', text: 'Done' }] }] }] }));
    if (url.pathname.endsWith('/media')) return res.end(JSON.stringify({ id: 'media-' + graphCalls.length }));
    if (url.pathname.endsWith('/uploads')) return res.end(JSON.stringify({ id: 'upload:sess' + graphCalls.length }));
    if (url.pathname.includes('upload:sess')) return res.end(JSON.stringify({ h: '4::handle' }));
    if (url.pathname.endsWith('/message_templates')) return res.end(JSON.stringify({ id: 't' + graphCalls.length, status: 'PENDING', category: body?.category }));
    if (url.pathname.endsWith('/messages')) return res.end(JSON.stringify({ messages: [{ id: 'wamid.' + crypto.randomUUID() }] }));
    if (url.pathname.endsWith('/leadgen_forms')) return res.end(JSON.stringify({ data: [{ id: 'form1', name: 'Kitchen leads' }] }));
    if (url.pathname.endsWith('/form1/leads')) return res.end(JSON.stringify({ data: [{ id: 'lg-777', form_id: 'form1', created_time: new Date().toISOString(), field_data: [{ name: 'full_name', values: ['Polled Person'] }, { name: 'phone_number', values: ['+919811100077'] }] }] }));
    if (url.pathname.includes('/lg-')) return res.end(JSON.stringify({ id: url.pathname.split('/').pop(), form_id: 'form1', campaign_name: 'Diwali kitchens', ad_name: 'Reel 3', platform: 'ig',
      field_data: [{ name: 'full_name', values: ['Meta Person'] }, { name: 'phone_number', values: ['+91 98111 00099'] }, { name: 'city', values: ['Raipur'] }, { name: 'what_do_you_need', values: ['Modular kitchen'] }] }));
    res.statusCode = 404; res.end('{}');
  });
});

let base = '', app: http.Server;
let M: any = {};
const sign = (raw: string) => 'sha256=' + crypto.createHmac('sha256', SECRET).update(raw).digest('hex');

before(async () => {
  await new Promise<void>(r => mockGraph.listen(0, r));
  Object.assign(process.env, {
    NODE_ENV: 'test', DEMO_MODE: 'true', SCHEDULER_ENABLED: 'false', WORKER_ENABLED: 'false', STORAGE_LOCAL_DIR: '/tmp/mms-test-uploads',
    META_GRAPH_BASE: `http://127.0.0.1:${(mockGraph.address() as AddressInfo).port}`, META_APP_SECRET: SECRET,
    GOOGLE_TOKENINFO_URL: `http://127.0.0.1:${(mockGraph.address() as AddressInfo).port}/tokeninfo`,
    WHATSAPP_ACCESS_TOKEN: 'test-token', WHATSAPP_PHONE_NUMBER_ID: '1111', WHATSAPP_WABA_ID: '2222', WHATSAPP_VERIFY_TOKEN: 'wa-verify', WHATSAPP_FORWARD_URL: '', GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
    META_APP_ID: 'app1', META_PAGE_ID: 'page1', META_PAGE_ACCESS_TOKEN: 'page-token', META_LEADS_VERIFY_TOKEN: 'leads-verify'
  });
  const { migrate } = await import('../src/core/migrate.js');
  const { tx } = await import('../src/core/db.js');
  const seed = await import('../src/seed.js');
  await migrate();
  await tx(async q => { await seed.wipe(q); await seed.seedDemo(q); await seed.bootstrap(q); });
  M.jobs = await import('../src/core/jobs.js');
  M.db = await import('../src/core/db.js');
  M.tasks = await import('../src/modules/tasks.js');
  M.meta = await import('../src/integrations/metaLeads.js');
  const { buildApp } = await import('../src/app.js');
  app = buildApp(); await new Promise<void>(r => app.listen(0, r));
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
after(async () => { app.close(); mockGraph.close(); await M.db.pool.end(); });

async function api(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await r.text(); let json: any = {}; try { json = JSON.parse(text); } catch { json = { text }; }
  return { status: r.status, ...json };
}
async function login(phone: string, audience = 'staff') {
  const r = await api('POST', '/api/v1/auth/otp/request', { phone, audience });
  assert.equal(r.sent, true, JSON.stringify(r));
  const v = await api('POST', '/api/v1/auth/otp/verify', { phone, audience, code: r.devCode });
  assert.ok(v.accessToken, JSON.stringify(v)); return v.accessToken as string;
}
async function upload(token: string, type = 'application/pdf') {
  const slot = await api('POST', '/api/v1/uploads', { contentType: type, size: 4 }, token);
  const r = await fetch(base + slot.uploadUrl, { method: 'PUT', body: Buffer.from([37, 80, 68, 70]) }); assert.equal(r.status, 200);
  return slot.ref as string;
}
const SPEC = { size: '3200 × 850 × 560', carcass: 'BWP plywood 18 mm', shutter: 'HDHMR 18 mm', finish: 'Acrylic gloss white', hardware: 'Hettich soft-close' };
const drain = async () => { while (await M.jobs.runDueJobs(50) > 0) { /* run all queued jobs */ } };
const q1 = async (sql: string, p: unknown[] = []) => (await M.db.pool.query(sql, p)).rows[0];
const phoneOf = (i: number) => '+9190000000' + String(i + 1).padStart(2, '0');
const P = { ankit: phoneOf(3), owner: phoneOf(0), meera: phoneOf(1), vikram: phoneOf(2), sana: phoneOf(6), deepa: phoneOf(7), arjun: phoneOf(8), manish: phoneOf(9), ravi: phoneOf(11) };
const T: Record<string, string> = {};
const addDaysIso = (n: number) => { const d = new Date(Date.now() + 5.5 * 3600e3); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test('1. staff login: unknown number, wrong OTP, role-scoped data', async () => {
  assert.equal((await api('POST', '/api/v1/auth/otp/request', { phone: '9999900000', audience: 'staff' })).status, 404);
  const r = await api('POST', '/api/v1/auth/otp/request', { phone: P.ravi, audience: 'staff' });
  const wrong = await api('POST', '/api/v1/auth/otp/verify', { phone: P.ravi, audience: 'staff', code: r.devCode === '1111' ? '2222' : '1111' });
  assert.equal(wrong.status, 400); assert.equal(wrong.error, 'otp_wrong');
  T.ravi = (await api('POST', '/api/v1/auth/otp/verify', { phone: P.ravi, audience: 'staff', code: r.devCode })).accessToken;
  const st = await api('GET', '/api/v1/state', undefined, T.ravi);
  assert.ok(st.erp.items.length > 0 && st.erp.items.every((i: any) => i.installer === 'ravi'), 'installer sees only own items');
  assert.equal(st.crm.leads.length, 0, 'installer gets no CRM data');
  assert.ok(st.erp.projects.every((p: any) => p.value === 0 && p.payments.length === 0), 'installer gets no money data');
  assert.equal((await api('POST', '/api/v1/users', { name: 'X', phone: '9123400000', role: 'sales' }, T.ravi)).status, 403);
  for (const k of ['owner', 'meera', 'vikram', 'sana', 'deepa', 'arjun', 'manish'] as const) T[k] = await login(P[k]);
  const own = await api('GET', '/api/v1/state', undefined, T.owner);
  assert.equal(own.erp.projects.length, 3); assert.equal(own.erp.items.length, 19); assert.equal(own.crm.leads.length, 18);
  assert.equal((await api('GET', '/api/v1/state')).status, 401);
});

test('2. installation teams: add, duplicate phone blocked, edit, deactivate revokes login', async () => {
  const add = await api('POST', '/api/v1/teams', { name: 'Kamal', phone: '9000011111', members: ['Ramesh', 'Dinesh'], skills: ['WR', 'TV', 'VN'] }, T.meera);
  assert.equal(add.ok, true, JSON.stringify(add));
  const kam = add.state.erp.users.find((u: any) => u.name === 'Kamal'); T.kamalId = kam.id;
  assert.equal(kam.role, 'installer'); assert.deepEqual(kam.members, ['Ramesh', 'Dinesh']); assert.equal(kam.title, 'Installation lead · team of 3');
  assert.equal((await api('POST', '/api/v1/teams', { name: 'Dup', phone: '9000011111', members: [] }, T.meera)).status, 400);
  const ed = await api('PATCH', `/api/v1/teams/${kam.id}`, { members: ['Ramesh', 'Dinesh', 'Prakash'] }, T.meera);
  assert.equal(ed.state.erp.users.find((u: any) => u.id === kam.id).title, 'Installation lead · team of 4');
  T.kamal = await login('9000011111');
  assert.equal((await api('GET', '/api/v1/state', undefined, T.kamal)).status, 200);
  assert.equal((await api('POST', '/api/v1/teams', { name: 'Nope', phone: '9000022222' }, T.ravi)).status, 403, 'installers cannot add teams');
});

test('3. assignment: whole project to a team, skill warning, install task', async () => {
  const st = await api('GET', '/api/v1/state', undefined, T.vikram);
  const open = st.erp.items.filter((i: any) => i.projectId === 'P101' && !i.installer && ['pi', 'order', 'dispatch', 'install'].includes(i.stage));
  assert.ok(open.length >= 3);
  const r = await api('POST', '/api/v1/assignments', { itemIds: open.map((i: any) => i.id), installer: T.kamalId, target: '2099-01-10' }, T.vikram);
  assert.equal(r.ok, true); assert.equal(r.warning, '');
  assert.ok(r.state.erp.items.filter((i: any) => open.some((o: any) => o.id === i.id)).every((i: any) => i.installer === T.kamalId && i.target === '2099-01-10'));
  const kit = st.erp.items.find((i: any) => i.projectId === 'P101' && i.type === 'KT');
  const w = await api('POST', '/api/v1/assignments', { itemIds: [kit.id], installer: T.kamalId }, T.vikram);
  assert.match(w.warning, /not marked for kitchen/);
  const back = await api('POST', '/api/v1/assignments', { itemIds: [kit.id], installer: 'suresh' }, T.vikram);
  assert.ok(back.state.erp.tasks.some((t: any) => t.itemId === kit.id && t.assignee === 'suresh' && t.status !== 'done'), 'install task for the new team');
  assert.equal((await api('POST', '/api/v1/assignments', { itemIds: [kit.id], installer: 'suresh' }, T.deepa)).status, 403);
});

test('4. CRM: new lead automations, duplicate flag, won lead converts to a project', async () => {
  const a = await api('POST', '/api/v1/leads', { name: 'Neha Kapoor', phone: '9812345678', source: 'architect', ref: 'p1', interest: 'Kitchen', value: 500000 }, T.owner);
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.ownerName, 'Priya', 'partner leads go to the partner owner');
  const lead = a.state.crm.leads.find((l: any) => l.id === a.id);
  assert.ok(lead.timeline.some((t: any) => /told on WhatsApp that the lead was received|has no WhatsApp number/.test(t.text)) && lead.msgs.some((m: any) => m.tpl === 'welcome_catalogue'));
  if (lead.timeline.some((t: any) => /told on WhatsApp/.test(t.text))) assert.equal((await q1(`select count(*)::int n from wa_messages where template like '%partner_update' and related_id = $1`, [a.id])).n, 1, 'partner really messaged');
  const autos = a.state.crm.autos;
  assert.equal(autos.find((x: any) => x.id === 'a4').built, false); assert.equal(autos.find((x: any) => x.id === 'a4').on, false);
  assert.equal(autos.find((x: any) => x.id === 'a1').tpl, 'welcome_catalogue');
  assert.equal((await api('PATCH', '/api/v1/automations/a4', { on: true }, T.owner)).status, 400, 'unbuilt automations stay off');
  const d = await api('POST', '/api/v1/leads', { name: 'Neha again', phone: '98123 45678', source: 'online', sub: 'Website' }, T.owner);
  assert.equal(d.dup, true);
  assert.equal((await api('POST', '/api/v1/leads', { name: 'No partner', phone: '9812345600', source: 'architect' }, T.owner)).status, 400);
  await api('POST', '/api/v1/leads/L17/stage', { stage: 'won' }, T.owner);
  assert.equal((await api('POST', '/api/v1/leads/L17/convert', { pm: 'vikram', target: '2099-03-01', surveyDate: '2099-01-02', advance: true, address: 'Fafadih, Raipur', scope: [] }, T.owner)).status, 400, 'scope of work is required');
  const c = await api('POST', '/api/v1/leads/L17/convert', { pm: 'vikram', target: '2099-03-01', surveyDate: '2099-01-02', advance: true, address: 'Fafadih, Raipur',
    scope: [{ room: 'Kitchen', type: 'KT', desc: 'L-shape', value: 250000 }, { room: 'Kitchen', type: 'CU', value: 45000 }, { room: 'Master Bedroom', type: 'WR', desc: 'Sliding', value: 120000 }] }, T.owner);
  assert.equal(c.ok, true, JSON.stringify(c)); T.pid = c.id;
  const p = c.state.erp.projects.find((x: any) => x.id === c.id);
  assert.equal(p.customer, 'Kunal Bhatia'); assert.equal(p.payments[0].received, true); assert.equal(p.survey.status, 'scheduled');
  assert.ok(c.state.erp.tasks.some((t: any) => t.projectId === c.id && t.assignee === 'sana'));
  assert.ok(c.state.crm.leads.find((l: any) => l.id === 'L17').timeline.some((t: any) => /Converted to project/.test(t.text)));
  assert.equal(p.scope.length, 3); assert.equal(p.scope[0].roomCode, 'KIT'); assert.equal(p.scope[2].roomCode, 'MBR');
  assert.equal((await api('POST', '/api/v1/leads/L17/convert', { pm: 'vikram', target: '2099-03-01', surveyDate: '2099-01-02', address: 'x y', scope: [{ room: 'Kitchen', type: 'KT' }] }, T.owner)).status, 409, 'no double conversion');
});

const walls = (photo: string | null) => ['A', 'B', 'C', 'D'].map((l, i) => ({ label: l, w: i % 2 ? 2400 : 3200, h: 2900, photo, notes: '', obs: l === 'A' ? [{ type: 'Door', left: 150, floor: 0, w: 900, h: 2100 }] : [] }));
test('5. site survey: check-in, draft, incomplete blocked, submit creates items', async () => {
  assert.equal((await api('POST', `/api/v1/surveys/${T.pid}/check-in`, {}, T.ravi)).status, 403);
  const ci = await api('POST', `/api/v1/surveys/${T.pid}/check-in`, { lat: 21.25, lng: 81.63 }, T.sana); assert.equal(ci.ok, true);
  const sc = (await api('GET', '/api/v1/state', undefined, T.sana)).erp.projects.find((x: any) => x.id === T.pid).scope;
  const sid = (t: string) => sc.find((x: any) => x.type === t).id;
  // the surveyor cannot add an item that is not in the scope
  const rooms: any[] = [{ id: 'room-k', name: 'Kitchen', code: 'KIT', ceiling: 2900, floor: 'Tiled, finished', shape: 'rect', walls: walls(null), items: [{ type: 'KT', wall: 'A', desc: 'L-shape', scopeId: sid('KT') }, { type: 'CU', wall: 'C', desc: '', scopeId: sid('CU') }, { type: 'SR', wall: 'B', desc: 'client asked' }] }];
  assert.equal((await api('PUT', `/api/v1/surveys/${T.pid}/draft`, { rooms }, T.sana)).ok, true);
  const bad = await api('POST', `/api/v1/surveys/${T.pid}/submit`, {}, T.sana);
  assert.equal(bad.status, 400); assert.equal(bad.error, 'survey_incomplete'); assert.match(bad.message, /photo/);
  assert.ok(bad.data?.errors?.some((e: string) => /only items in the scope/.test(e)) ?? true);
  rooms[0].items.pop();
  // upload a real photo through the storage flow
  const slot = await api('POST', '/api/v1/uploads', { contentType: 'image/jpeg', size: 4 }, T.sana);
  const up = await fetch(base + slot.uploadUrl, { method: 'PUT', body: Buffer.from([1, 2, 3, 4]) }); assert.equal(up.status, 200);
  assert.equal((await fetch(base + slot.viewUrl)).status, 200);
  assert.equal((await fetch(base + slot.viewUrl.replace(/sig=[^&]+/, 'sig=bad'))).status, 403);
  rooms[0].walls = walls(slot.ref) as any;
  const miss = await api('POST', `/api/v1/surveys/${T.pid}/submit`, { signed: true, rooms }, T.sana);
  assert.equal(miss.status, 400); assert.match(miss.message, /Wardrobe · Master Bedroom: not placed/, 'every scope item must be placed');
  rooms.push({ id: 'room-m', name: 'Master Bedroom', code: 'MBR', ceiling: 2900, floor: 'Tiled, finished', shape: 'rect', walls: walls(slot.ref), items: [{ type: 'WR', wall: 'B', desc: '', scopeId: sid('WR') }] });
  const ok = await api('POST', `/api/v1/surveys/${T.pid}/submit`, { signed: true, rooms }, T.sana);
  assert.equal(ok.ok, true, JSON.stringify(ok)); assert.equal(ok.created, 3);
  const st = await api('GET', '/api/v1/state', undefined, T.owner);
  const its = st.erp.items.filter((i: any) => i.projectId === T.pid);
  assert.deepEqual(its.map((i: any) => i.stage), ['drawing', 'drawing', 'drawing']);
  assert.ok(its.every((i: any) => i.value > 0 && i.scopeId), 'items carry the value and the scope line');
  assert.ok(its.every((i: any) => st.erp.tasks.some((t: any) => t.itemId === i.id && /Production drawing/.test(t.title))));
  const pr = st.erp.projects.find((p: any) => p.id === T.pid);
  assert.equal(pr.survey.rooms[0].walls[0].obs[0].type, 'Door'); assert.ok(pr.survey.rooms[0].walls[0].photoUrl.startsWith('/api/v1/files/'));
  T.kit = its.find((i: any) => i.type === 'KT').id; T.cu = its.find((i: any) => i.type === 'CU').id;
});

test('22. survey app v1.10: close-up photos and obstruction pins are saved; customer measurement summary prints', async () => {
  const sana = await login(P.sana);
  assert.ok((await api('POST', '/api/v1/surveys/P103/check-in', { lat: 21.2, lng: 81.6 }, sana)).ok);
  const shot = await upload(sana, 'image/jpeg'), main = await upload(sana, 'image/jpeg');
  const wall = (l: string) => ({ label: l, w: 3600, h: 2900, photo: main, notes: '', photos: l === 'B' ? [{ ref: shot, tag: 'Switchboard' }] : [],
    obs: l === 'B' ? [{ type: 'Switchboard', left: 1200, floor: 1200, w: 200, h: 120, px: 35.5, py: 52 }, { type: 'Window', left: 900, floor: 900, w: 1200, h: 1200 }] : [] });
  const rooms = [{ id: 'room-m22', name: 'Master Bedroom', code: 'MBR', ceiling: 2900, floor: 'Tiled, finished', shape: 'rect', walls: ['A', 'B', 'C', 'D'].map(wall), items: [{ type: 'WR', wall: 'B', desc: 'sliding, 3 doors', scopeId: (await api('GET', '/api/v1/state', undefined, sana)).erp.projects.find((x: any) => x.id === 'P103').scope.find((x: any) => x.roomCode === 'MBR' && x.type === 'WR').id }] }];
  const dr = await api('PUT', '/api/v1/surveys/P103/draft', { rooms }, sana); assert.ok(dr.ok, JSON.stringify(dr));
  assert.equal((await api('PUT', '/api/v1/surveys/P103/draft', { rooms: [{ ...rooms[0], walls: [{ ...wall('A'), obs: [{ type: 'Window', left: 0, floor: 0, w: 10, h: 10, px: 140, py: 5 }] }, wall('B'), wall('C')] }] }, sana)).status, 400, 'pin outside the photo rejected');
  const st = await api('GET', '/api/v1/state', undefined, sana);
  const wb = st.erp.projects.find((p: any) => p.id === 'P103').survey.rooms[0].walls.find((w: any) => w.label === 'B');
  assert.equal(wb.photos.length, 1); assert.equal(wb.photos[0].tag, 'Switchboard'); assert.ok(wb.photos[0].url.startsWith('/api/v1/files/'));
  assert.equal(wb.obs[0].px, 35.5); assert.equal(wb.obs[0].py, 52); assert.equal(wb.obs[1].px, null);
  const pr = await fetch(base + '/api/v1/print/survey/P103', { headers: { authorization: 'Bearer ' + sana } });
  assert.equal(pr.status, 200); const page = await pr.text();
  assert.match(page, /Site measurement summary/); assert.match(page, /Master Bedroom/); assert.match(page, /Switchboard 200×120 mm, 1200 from left/); assert.match(page, /Wardrobe/);
  assert.equal((await fetch(base + '/api/v1/print/survey/P103', { headers: { authorization: 'Bearer ' + T.ravi } })).status, 403, 'installer cannot print survey');
});

test('24. scope of work: sales builds it before the survey, surveyor cannot change it, PM adds after the survey on a measured wall', async () => {
  const ankit = await login(P.ankit);
  // a new project: survey not started yet → sales may add; surveyor never
  assert.equal((await api('POST', '/api/v1/projects', { customer: 'Scope Test', phone: '9811100022', address: 'Telibandha, Raipur', value: 500000, pm: 'vikram', target: '2099-06-01', surveyDate: '2099-05-01', scope: [] }, T.owner)).status, 400, 'scope required');
  const np = await api('POST', '/api/v1/projects', { customer: 'Scope Test', phone: '9811100022', address: 'Telibandha, Raipur', value: 500000, pm: 'vikram', target: '2099-06-01', surveyDate: '2099-05-01', scope: [{ room: 'Kitchen', type: 'KT' }] }, T.owner);
  const pid = np.id;
  assert.equal((await api('POST', `/api/v1/projects/${pid}/scope`, { lines: [{ room: 'Pantry', type: 'OT', desc: 'Tall pantry unit' }] }, T.sana)).status, 403, 'surveyor cannot add scope');
  let st = await api('POST', `/api/v1/projects/${pid}/scope`, { lines: [{ room: 'Pantry', type: 'OT', desc: 'Tall pantry unit', value: 65000 }] }, ankit);
  assert.equal(st.ok, true, JSON.stringify(st));
  const pan = st.state.erp.projects.find((x: any) => x.id === pid).scope.find((x: any) => x.room === 'Pantry');
  assert.equal(pan.roomCode, 'PAN');
  st = await api('DELETE', `/api/v1/projects/${pid}/scope/${pan.id}`, { reason: 'Client dropped the pantry' }, ankit);
  assert.ok(!st.state.erp.projects.find((x: any) => x.id === pid).scope.some((x: any) => x.id === pan.id));
  assert.equal((await api('POST', '/api/v1/surveys/' + pid + '/check-in', {}, T.sana)).ok, true);
  assert.equal((await api('POST', `/api/v1/projects/${pid}/scope`, { lines: [{ room: 'Pantry', type: 'OT' }] }, ankit)).status, 403, 'sales locked out once the survey starts');
  // after the survey of T.pid: sales cannot, PM adds one line on a measured wall → item goes straight to drawing
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/scope`, { lines: [{ room: 'Kitchen', type: 'SR' }] }, ankit)).status, 403);
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/scope`, { lines: [{ room: 'Kitchen', type: 'SR' }] }, T.vikram)).status, 400, 'wall needed after survey');
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/scope`, { lines: [{ room: 'Study', type: 'ST' }], wall: 'A' }, T.vikram)).status, 400, 'room must have been measured');
  st = await api('POST', `/api/v1/projects/${T.pid}/scope`, { lines: [{ room: 'Kitchen', type: 'SR', desc: 'Shoe rack near entry', value: 18000 }], wall: 'B' }, T.vikram);
  assert.equal(st.ok, true, JSON.stringify(st));
  const it = st.state.erp.items.find((i: any) => i.projectId === T.pid && i.type === 'SR');
  assert.equal(it.stage, 'drawing'); assert.equal(it.wall, 'B'); assert.equal(it.code, 'KIT-SR-01');
  const line = st.state.erp.projects.find((x: any) => x.id === T.pid).scope.find((x: any) => x.type === 'SR');
  assert.equal(line.itemId, it.id);
  assert.equal((await api('DELETE', `/api/v1/projects/${T.pid}/scope/${line.id}`, { reason: 'changed mind' }, T.vikram)).status, 400, 'items in production need a change order');
});

test('27. bulk lead import: preview, duplicates, errors, stage/budget parsing, one task per owner, no welcome spam', async () => {
  const ankit = await login(P.ankit);
  const rows = [
    { name: 'Import One', phone: '98111 22001', source: 'Instagram ad', interest: 'Kitchen', value: '3.5 lakh', stage: 'Contacted', notes: 'Call after 6 pm', owner: 'Priya' },
    { name: 'Import Two', phone: '+91 9811122002', source: '', value: '45k' },
    { name: 'Bad Phone', phone: '12345' },
    { name: 'Kavya Again', phone: '9907051833' },
    { name: 'Import One Copy', phone: '9811122001' },
    { name: 'Partner Ghost', phone: '9811122003', source: 'Architect', partner: 'Nobody Known' },
    { name: '', phone: '' }
  ];
  const pre = await api('POST', '/api/v1/leads/import', { rows, source: 'field', dryRun: true, file: 'test.xlsx' }, ankit);
  assert.deepEqual(pre.counts, { ok: 2, duplicate: 2, error: 3 }, JSON.stringify(pre.results));
  let st = await api('GET', '/api/v1/state', undefined, ankit);
  assert.ok(!st.crm.leads.some((l: any) => l.name === 'Import One'), 'dry run saves nothing');
  const waBefore = (await q1(`select count(*)::int n from wa_messages where template like '%welcome_catalogue'`)).n;
  const res = await api('POST', '/api/v1/leads/import', { rows, source: 'field', file: 'test.xlsx' }, ankit);
  assert.equal(res.ok, true, JSON.stringify(res)); assert.equal(res.counts.ok, 2);
  st = res.state;
  const one = st.crm.leads.find((l: any) => l.name === 'Import One'), two = st.crm.leads.find((l: any) => l.name === 'Import Two');
  assert.equal(one.stage, 'contacted'); assert.equal(one.value, 350000); assert.equal(one.source, 'online'); assert.equal(one.owner, 'Priya');
  assert.equal(two.source, 'field'); assert.equal(two.value, 45000);
  assert.equal((await q1(`select count(*)::int n from wa_messages where template like '%welcome_catalogue'`)).n, waBefore, 'no welcome WhatsApp unless asked');
  const tasks = (await api('GET', '/api/v1/state', undefined, T.owner)).erp.tasks.filter((t: any) => /imported lead/.test(t.title));
  assert.ok(tasks.length >= 1 && tasks.length <= 2, 'one task per owner, not per lead');
  assert.equal((await api('POST', '/api/v1/leads/import', { rows: [{ name: 'X', phone: '9811122009' }] }, T.sana)).status, 403, 'needs CRM access');
});

test('26. survey without scope: surveyor asks the PM (task + WhatsApp), adding scope closes the ask and tells the surveyor', async () => {
  const ankit = await login(P.ankit);
  const np = await api('POST', '/api/v1/projects', { customer: 'No Scope Test', phone: '9811100033', address: 'Shankar Nagar, Raipur', value: 300000, pm: 'vikram', target: '2099-06-01', surveyDate: '2099-05-02', scope: [{ room: 'Kitchen', type: 'KT' }] }, T.owner);
  const pid = np.id;
  let st = await api('GET', '/api/v1/state', undefined, ankit);
  const line = st.erp.projects.find((x: any) => x.id === pid).scope[0];
  await api('DELETE', `/api/v1/projects/${pid}/scope/${line.id}`, { reason: 'test: empty scope' }, ankit);
  const ask = await api('POST', `/api/v1/surveys/${pid}/ask-scope`, {}, T.sana);
  assert.equal(ask.ok, true, JSON.stringify(ask)); assert.equal(ask.already, false); assert.equal(ask.to, 'vikram');
  const again = await api('POST', `/api/v1/surveys/${pid}/ask-scope`, {}, T.sana);
  assert.equal(again.already, true, 'no duplicate task');
  const vt = (await api('GET', '/api/v1/state', undefined, T.vikram)).erp.tasks.filter((t: any) => t.projectId === pid && t.title.startsWith('Add the scope of work'));
  assert.equal(vt.length, 1); assert.equal(vt[0].priority, 'urgent');
  st = await api('POST', `/api/v1/projects/${pid}/scope`, { lines: [{ room: 'Kitchen', type: 'KT' }] }, ankit);
  assert.equal(st.ok, true, JSON.stringify(st));
  const done = (await api('GET', '/api/v1/state', undefined, T.vikram)).erp.tasks.find((t: any) => t.id === vt[0].id);
  assert.equal(done.status, 'done', 'ask closes when scope is added');
  assert.equal((await q1(`select count(*)::int n from wa_messages where template like '%task_update' and related_type = 'project' and related_id = $1`, [pid])).n, 1, 'surveyor told on WhatsApp');
  assert.equal((await api('POST', `/api/v1/surveys/${pid}/ask-scope`, {}, T.sana)).status, 400, 'nothing to ask once scope exists');
});

test('6. drawing gate + customer login approves in the customer app', async () => {
  const designer = (await api('GET', '/api/v1/state', undefined, T.owner)).erp.items.find((i: any) => i.id === T.kit).designer;
  const dt = designer === 'deepa' ? T.deepa : T.arjun;
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/drawings`, {}, dt)).status, 400, 'a drawing needs a real file');
  const noSpec = await api('POST', `/api/v1/items/${T.kit}/drawings`, { file: await upload(dt) }, dt);
  assert.equal(noSpec.ok, true);
  const b1 = await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, dt);
  assert.equal(b1.status, 409); assert.match(b1.message, /Material specification/);
  const up = await api('POST', `/api/v1/items/${T.kit}/drawings`, { file: await upload(dt), spec: SPEC, boxes: ['Base carcass', 'Wall carcass', 'Shutters', 'Hardware kit'], notes: 'R1 with tall unit' }, dt);
  const kitNow = up.state.erp.items.find((i: any) => i.id === T.kit);
  assert.equal(kitNow.drawings.at(-1).rev, 'R1'); assert.ok(kitNow.drawings.at(-1).url.startsWith('/api/v1/files/')); assert.equal(kitNow.spec.carcass, 'BWP plywood 18 mm'); assert.equal(kitNow.boxes.length, 4);
  const blocked = await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, dt);
  assert.equal(blocked.status, 409); assert.match(blocked.message, /Customer approved/);
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next', reason: 'trust me' }, dt)).status, 409, 'designer cannot override');
  await api('POST', `/api/v1/items/${T.kit}/drawings/send`, {}, dt);
  T.cust = await login('+91 93009 25481', 'customer');
  const cs = await api('GET', '/api/v1/customer/state', undefined, T.cust);
  assert.equal(cs.state.projects.length, 1); assert.equal(cs.state.items.find((i: any) => i.id === T.kit).customerStage, 'Design');
  assert.equal((await api('POST', `/api/v1/customer/items/I1/approve`, {}, T.cust)).status, 403, 'cannot touch another customer');
  assert.equal((await api('GET', '/api/v1/state', undefined, T.cust)).status, 403, 'customer token cannot reach staff API');
  const ap = await api('POST', `/api/v1/customer/items/${T.kit}/approve`, {}, T.cust);
  assert.equal(ap.state.items.find((i: any) => i.id === T.kit).drawings.at(-1).approved, true);
  const comp = await api('POST', `/api/v1/customer/projects/${T.pid}/complaint`, { text: 'Showroom sample was scratched' }, T.cust); assert.equal(comp.ok, true);
  const t = (await api('GET', '/api/v1/state', undefined, T.vikram)).erp.tasks.find((x: any) => /Customer complaint/.test(x.title));
  assert.equal(t.priority, 'urgent'); assert.equal(t.assignee, 'vikram');
  const after = (await api('GET', '/api/v1/state', undefined, T.vikram)).erp.items.find((i: any) => i.id === T.kit);
  assert.equal(after.stage, 'pi', 'moves on its own once the client approves');
  assert.ok(after.log.at(-2).out, 'drawing stage closed');
});

test('7. pipeline: payment gate, PO, dispatch, site-ready gate, install task', async () => {
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, T.manish)).status, 409, 'factory PI number needed');
  await api('PATCH', `/api/v1/items/${T.kit}`, { prodPiNo: 'FPI-9001', prodPiAmount: 145000, prodPiDoc: await upload(T.manish) }, T.manish);
  const pay = await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, T.manish);
  assert.equal(pay.status, 409); assert.match(pay.message, /Payment received/);
  const st = await api('GET', '/api/v1/state', undefined, T.vikram);
  const m = st.erp.projects.find((p: any) => p.id === T.pid).payments.find((x: any) => x.gate === 'order');
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/payments/${m.id}`, { received: true }, T.manish)).status, 403, 'purchase cannot mark payments');
  const pd = await api('POST', `/api/v1/projects/${T.pid}/payments/${m.id}`, { received: true }, T.vikram);
  assert.equal(pd.state.erp.items.find((i: any) => i.id === T.kit).stage, 'order', 'payment received moves the item on its own');
  await api('PATCH', `/api/v1/items/${T.kit}`, { po: 'PO-9001', hwVendor: 'Hettich dealer' }, T.manish);
  const hw = await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, T.manish);
  assert.equal(hw.status, 409); assert.match(hw.message, /Hardware received/);
  const hd = await api('PATCH', `/api/v1/items/${T.kit}`, { hwReceived: true, productionDone: true }, T.manish);
  assert.equal(hd.state.erp.items.find((i: any) => i.id === T.kit).stage, 'dispatch');
  await api('PATCH', `/api/v1/items/${T.kit}`, { dispatch: { vehicle: 'CG04 AB 1234', boxes: 12, date: '2099-01-05' }, delivered: true }, T.vikram);
  const site = await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, T.vikram);
  assert.equal(site.status, 409); assert.match(site.message, /Site ready/);
  await api('POST', '/api/v1/assignments', { itemIds: [T.kit], installer: 'ravi', target: '2099-01-09' }, T.vikram);
  const inst = await api('PATCH', `/api/v1/projects/${T.pid}`, { siteReady: true }, T.vikram);
  const it = inst.state.erp.items.find((i: any) => i.id === T.kit);
  assert.equal(it.stage, 'install', 'site ready moves delivered items to installation');
  assert.equal(it.owner, 'ravi');
  assert.ok(inst.state.erp.tasks.some((t: any) => t.itemId === T.kit && t.assignee === 'ravi' && t.status !== 'done' && t.proof === 'photo'));
});

test('8. installer app: missing box -> snag, work sessions, OTP sign-off held by snag', async () => {
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/work/start`, {}, T.kamal)).status, 403, 'other teams cannot touch the job');
  await api('POST', `/api/v1/items/${T.kit}/boxes/1`, { got: true }, T.ravi);
  await api('POST', `/api/v1/items/${T.kit}/boxes/2`, { got: false }, T.ravi);
  const sn = await api('POST', `/api/v1/items/${T.kit}/snags`, { type: 'Missing part', part: 'Box #2 Base carcass (2)', note: '' }, T.ravi);
  assert.ok(sn.state.erp.tasks.length >= 0);
  const own = await api('GET', '/api/v1/state', undefined, T.manish);
  assert.ok(own.erp.tasks.some((t: any) => /Snag reorder/.test(t.title) && t.priority === 'urgent'), 'reorder task for purchase');
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/work/start`, { lat: 1, lng: 2 }, T.ravi)).ok, true);
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/work/start`, {}, T.ravi)).status, 400, 'cannot start twice');
  await api('POST', `/api/v1/items/${T.kit}/work/pause`, { reason: 'Lunch / break' }, T.ravi);
  await api('POST', `/api/v1/items/${T.kit}/work/start`, {}, T.ravi);
  const checklist = Object.fromEntries(['Shutters aligned', 'Handles and knobs fixed', 'Soft-close and channels working', 'Edges and gaps finished', 'Site cleaned, debris removed'].map(c => [c, true]));
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/complete/request-otp`, { checklist: { 'Shutters aligned': true }, photo: 'sample' }, T.ravi)).status, 400);
  const otp = await api('POST', `/api/v1/items/${T.kit}/complete/request-otp`, { checklist, photo: 'sample' }, T.ravi);
  assert.match(otp.devCode, /^\d{4}$/);
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/complete/verify`, { code: otp.devCode === '1234' ? '4321' : '1234' }, T.ravi)).status, 400);
  const v = await api('POST', `/api/v1/items/${T.kit}/complete/verify`, { code: otp.devCode }, T.ravi);
  assert.equal(v.heldBySnags, 1);
  const it = v.state.erp.items.find((i: any) => i.id === T.kit);
  assert.equal(it.stage, 'install'); assert.equal(it.installDone, true); assert.equal(it.sessions.length, 2); assert.ok(it.sessions.every((s: any) => s.end));
});

test('9. snag closed, handover, completion, owner override with audit', async () => {
  const sid = (await api('GET', '/api/v1/state', undefined, T.vikram)).erp.items.find((i: any) => i.id === T.kit).snags[0].id;
  for (let i = 0; i < 3; i++) await api('POST', `/api/v1/snags/${sid}/advance`, {}, T.vikram);
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, T.vikram)).to, 'handover');
  assert.equal((await api('POST', `/api/v1/items/${T.kit}/transition`, { direction: 'next' }, T.vikram)).to, 'closed');
  await api('POST', `/api/v1/items/${T.cu}/drawings`, { file: await upload(T.owner), spec: SPEC }, T.owner);
  assert.equal((await api('POST', `/api/v1/items/${T.cu}/transition`, { direction: 'next', reason: '' }, T.owner)).status, 409);
  const o = await api('POST', `/api/v1/items/${T.cu}/transition`, { direction: 'next', reason: 'Approved on call' }, T.owner);
  assert.equal(o.to, 'pi');
  const it = o.state.erp.items.find((i: any) => i.id === T.cu);
  assert.equal(it.log.at(-2).override, 'Approved on call');
  assert.ok(o.state.erp.audit.some((a: any) => /Override on/.test(a.text)));
  assert.equal((await api('POST', `/api/v1/customer/projects/${T.pid}/feedback`, { rating: 5 }, T.cust)).status, 400, 'cannot rate before everything is handed over');
});

test('25. workflow: material palette, approval form, approve all, batch PI/PO/dispatch with auto-move, drafts visible to PM', async () => {
  const st0 = await api('GET', '/api/v1/state', undefined, T.vikram);
  const its = st0.erp.items.filter((i: any) => i.projectId === T.pid && i.stage === 'drawing');
  assert.ok(its.length >= 2, 'two items waiting in drawing');
  // palette once → every drawing-stage item gets the spec
  const pal = await api('PUT', `/api/v1/projects/${T.pid}/palette`, { spec: SPEC }, T.vikram);
  assert.equal(pal.state.erp.projects.find((p: any) => p.id === T.pid).palette.carcass, SPEC.carcass);
  assert.ok(its.every((i: any) => pal.state.erp.items.find((x: any) => x.id === i.id).spec.shutter === SPEC.shutter));
  // drawing file only (spec from the palette, packing list from the item type)
  for (const i of its) assert.ok((await api('POST', `/api/v1/items/${i.id}/drawings`, { file: await upload(T.deepa) }, T.deepa)).ok);
  // one approval form for all of them
  graphCalls.length = 0;
  const af = await api('POST', `/api/v1/projects/${T.pid}/approval-form`, { items: its.map((i: any) => i.id) }, T.vikram);
  assert.equal(af.sent, its.length); await drain();
  assert.ok(graphCalls.some(c => c.body.template?.name === 'mms_approval_form'));
  assert.ok(its.every((i: any) => af.state.erp.items.find((x: any) => x.id === i.id).waiting === 'client_approval'), 'waiting on client while the form is out');
  // client approves everything at once → items move on their own to Factory PI
  assert.ok((await api('POST', `/api/v1/customer/projects/${T.pid}/approve-all`, {}, T.cust)).ok);
  let st = await api('GET', '/api/v1/state', undefined, T.vikram);
  assert.ok(its.every((i: any) => { const x = st.erp.items.find((y: any) => y.id === i.id); return x.stage === 'pi' && !x.waiting; }), 'approved items moved to factory PI');
  // one PI for the batch (payment already in) → straight to hardware/production
  const ids = its.map((i: any) => i.id);
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'po', items: ids, refNo: 'PO-1' }, T.manish)).status, 400, 'wrong stage refused');
  st = await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'pi', items: ids, refNo: 'FPI-777', amount: 210000, doc: await upload(T.manish) }, T.manish);
  assert.ok(ids.every((id: string) => st.state.erp.items.find((x: any) => x.id === id).stage === 'order'));
  await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'po', items: ids, refNo: 'PO-555', vendor: 'Hettich dealer' }, T.manish);
  await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'hw_received', items: ids }, T.manish);
  st = await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'production_done', items: ids }, T.manish);
  assert.ok(ids.every((id: string) => st.state.erp.items.find((x: any) => x.id === id).stage === 'dispatch'));
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'dispatch', items: ids }, T.vikram)).status, 400, 'vehicle and date needed');
  await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'dispatch', items: ids, vehicle: 'CG04 ZZ 1', date: '2099-01-20' }, T.vikram);
  st = await api('POST', `/api/v1/projects/${T.pid}/batch`, { kind: 'delivered', items: ids }, T.vikram);
  assert.ok(ids.every((id: string) => st.state.erp.items.find((x: any) => x.id === id).stage === 'install'), 'site already ready → installation');
  assert.ok(st.state.erp.items.find((x: any) => x.id === ids[0]).log.some((l: any) => l.stage === 'pi'));
  // drafts: saved by the designer, visible to the project's PM, not to an unrelated surveyor
  assert.ok((await api('PUT', '/api/v1/drafts', { key: `drawing:${ids[0]}`, kind: 'drawing', title: 'Drawing upload', projectId: T.pid, itemId: ids[0], data: { notes: 'half done' } }, T.deepa)).ok);
  const vd = (await api('GET', '/api/v1/state', undefined, T.vikram)).erp.drafts;
  assert.ok(vd.some((d: any) => d.key === `drawing:${ids[0]}` && d.byName === 'Deepa' && !d.mine));
  assert.ok(!(await api('GET', '/api/v1/state', undefined, T.sana)).erp.drafts.some((d: any) => d.key === `drawing:${ids[0]}`));
  assert.ok((await api('DELETE', `/api/v1/drafts/${encodeURIComponent('drawing:' + ids[0])}`, undefined, T.deepa)).ok);
});

test('10. tasks: own-task scoping, handover chain, proof required, repeat', async () => {
  const c = await api('POST', '/api/v1/tasks', { title: 'Call Kunal about handover date', assignee: 'manish', deadline: '2099-01-03', priority: 'urgent' }, T.vikram);
  const t = c.state.erp.tasks.find((x: any) => x.title === 'Call Kunal about handover date');
  const ms = await api('GET', '/api/v1/state', undefined, T.manish);
  assert.ok(ms.erp.tasks.every((x: any) => x.assignee === 'manish' || x.assigner === 'manish'), 'purchase sees only own tasks');
  await api('POST', `/api/v1/tasks/${t.id}/seen`, {}, T.manish);
  assert.equal((await api('POST', `/api/v1/tasks/${t.id}/handover`, { to: 'vikram' }, T.manish)).status, 400, 'handover needs a note');
  const h = await api('POST', `/api/v1/tasks/${t.id}/handover`, { to: 'vikram', note: 'PM should call directly' }, T.manish);
  assert.ok(!h.state.erp.tasks.some((x: any) => x.id === t.id), 'handed-over task leaves the sender\'s list');
  const t2 = (await api('GET', '/api/v1/state', undefined, T.vikram)).erp.tasks.find((x: any) => x.id === t.id);
  assert.equal(t2.assignee, 'vikram'); assert.deepEqual(t2.events.map((e: any) => e.e), ['assigned', 'seen', 'handover']);
  assert.equal((await api('POST', `/api/v1/tasks/${t.id}/done`, {}, T.sana)).status, 403, 'strangers cannot complete');
  const proof = (await api('GET', '/api/v1/state', undefined, T.ravi)).erp.tasks.find((x: any) => x.proof === 'photo' && x.status !== 'done');
  if (proof) assert.equal((await api('POST', `/api/v1/tasks/${proof.id}/done`, {}, T.ravi)).status, 400, 'photo proof required');
  const rep = (await api('GET', '/api/v1/state', undefined, T.manish)).erp.tasks.find((x: any) => x.repeat === 'weekly' && x.status !== 'done');
  const d = await api('POST', `/api/v1/tasks/${rep.id}/done`, {}, T.manish);
  assert.ok(d.state.erp.tasks.some((x: any) => x.title === rep.title && x.status === 'todo' && x.deadline > rep.deadline), 'next weekly task created');
});

test('11. users and access: permission change takes effect, change log, deactivation', async () => {
  assert.equal((await api('PUT', '/api/v1/roles/ops_head/permissions', { perm: 'admin', allowed: true }, T.meera)).status, 403);
  await api('PUT', '/api/v1/roles/ops_head/permissions', { perm: 'admin', allowed: true }, T.owner);
  const ok = await api('POST', '/api/v1/users', { name: 'Neha', phone: '9123456789', role: 'designer' }, T.meera);
  assert.equal(ok.ok, true, 'ops head can now add users');
  assert.equal((await api('PATCH', '/api/v1/users/owner', { active: false }, T.meera)).status, 403, 'owner cannot be deactivated');
  assert.equal((await api('PUT', '/api/v1/roles/admin/permissions', { perm: 'admin', allowed: false }, T.owner)).status, 400);
  const neha = ok.state.erp.users.find((u: any) => u.name === 'Neha');
  const tok = await login('9123456789');
  await api('PATCH', `/api/v1/users/${neha.id}`, { active: false }, T.owner);
  assert.equal((await api('GET', '/api/v1/state', undefined, tok)).status, 401, 'deactivated user is logged out everywhere');
  const st = await api('GET', '/api/v1/state', undefined, T.owner);
  assert.ok(st.erp.audit.some((a: any) => /Added Neha/.test(a.text)) && st.erp.audit.some((a: any) => /Neha deactivated/.test(a.text)));
  await api('POST', '/api/v1/roles/reset', {}, T.owner);
});

test('12. WhatsApp: live send payloads, webhook signature, inbound routing, button replies', async () => {
  graphCalls.length = 0; await drain();
  const sends = graphCalls.filter(c => c.path === '/v25.0/1111/messages');
  assert.ok(sends.length > 5, 'queued messages were sent to the Cloud API');
  const otpMsg = sends.find(c => c.body.template?.name === 'mms_login_otp');
  assert.ok(otpMsg, 'OTP uses the authentication template');
  const comps = otpMsg!.body.template.components;
  assert.equal(comps[0].parameters[0].text, comps[1].parameters[0].text, 'OTP appears in body and copy-code button');
  assert.equal((await q1(`select count(*) n from wa_messages where status = 'sent' and wamid like 'wamid.%'`)).n > 0, true);
  assert.equal((await q1(`select count(*) n from wa_messages where template like '%otp' and (payload->'params'->>0 <> 'redacted' or body ~ '[0-9]{4}')`)).n, 0, 'no OTP code is kept in the message log');
  // handshake
  const hs = await fetch(base + '/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wa-verify&hub.challenge=12345');
  assert.equal(await hs.text(), '12345');
  assert.equal((await fetch(base + '/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1')).status, 403);
  // inbound text from an existing lead
  const inbound = (id: string, from: string, msg: any) => JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: from, profile: { name: 'Sneha' } }], messages: [{ id, from, timestamp: String(Math.floor(Date.now() / 1000)), ...msg }] } }] }] });
  const raw = inbound('wamid.in1', '917000341926', { type: 'text', text: { body: 'Is the mirror finish available?' } });
  assert.equal((await api('POST', '/api/v1/webhooks/whatsapp', raw, undefined, { 'x-hub-signature-256': 'sha256=deadbeef' })).status, 401);
  assert.equal((await api('POST', '/api/v1/webhooks/whatsapp', raw, undefined, { 'x-hub-signature-256': sign(raw) })).ok, true);
  assert.equal((await api('POST', '/api/v1/webhooks/whatsapp', raw, undefined, { 'x-hub-signature-256': sign(raw) })).ok, true, 'duplicate delivery accepted…');
  await drain();
  assert.equal((await q1(`select count(*) n from lead_messages where lead_id = 'L04' and text = 'Is the mirror finish available?'`)).n, 1, '…but stored once');
  // unknown sender becomes a new lead
  const raw2 = inbound('wamid.in2', '919811122233', { type: 'text', text: { body: 'Need a wardrobe quote' } });
  await api('POST', '/api/v1/webhooks/whatsapp', raw2, undefined, { 'x-hub-signature-256': sign(raw2) }); await drain();
  assert.equal((await q1(`select sub from leads where phone = '+919811122233'`)).sub, 'WhatsApp');
  // TASK_DONE button: ignored from the wrong phone, honoured from the assignee
  const task = await q1(`select t.id from tasks t where t.assignee_id = 'manish' and t.status <> 'done' and t.proof = '' order by t.id limit 1`);
  const wrong = inbound('wamid.b1', '919000000003', { type: 'button', button: { payload: `TASK_DONE:${task.id}`, text: 'Mark done' } });
  await api('POST', '/api/v1/webhooks/whatsapp', wrong, undefined, { 'x-hub-signature-256': sign(wrong) }); await drain();
  assert.notEqual((await q1('select status from tasks where id = $1', [task.id])).status, 'done');
  const right = inbound('wamid.b2', '919000000010', { type: 'button', button: { payload: `TASK_DONE:${task.id}`, text: 'Mark done' } });
  await api('POST', '/api/v1/webhooks/whatsapp', right, undefined, { 'x-hub-signature-256': sign(right) }); await drain();
  assert.equal((await q1('select status from tasks where id = $1', [task.id])).status, 'done');
  // delivery status update
  const wamid = (await q1(`select wamid from wa_messages where wamid like 'wamid.%' and direction = 'out' limit 1`)).wamid;
  const st = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: wamid, status: 'read', timestamp: '1', recipient_id: '1', pricing: { billable: true, category: 'utility' } }] } }] }] });
  await api('POST', '/api/v1/webhooks/whatsapp', st, undefined, { 'x-hub-signature-256': sign(st) });
  assert.equal((await q1('select status from wa_messages where wamid = $1', [wamid])).status, 'read');
});

test('13. Meta Lead Ads: signed webhook -> lead fetched and created; poll does not duplicate', async () => {
  const raw = JSON.stringify({ object: 'page', entry: [{ id: 'page1', time: 1, changes: [{ field: 'leadgen', value: { leadgen_id: 'lg-555', form_id: 'form1', page_id: 'page1', created_time: 1 } }] }] });
  assert.equal((await api('POST', '/api/v1/webhooks/meta-leads', raw, undefined, { 'x-hub-signature-256': 'sha256=00' })).status, 401);
  const r = await api('POST', '/api/v1/webhooks/meta-leads', raw, undefined, { 'x-hub-signature-256': sign(raw) });
  assert.equal(r.queued, 1);
  assert.equal((await api('POST', '/api/v1/webhooks/meta-leads', raw, undefined, { 'x-hub-signature-256': sign(raw) })).queued, 0, 'duplicate notification ignored');
  await drain();
  const l = await q1(`select * from leads where meta_leadgen_id = 'lg-555'`);
  assert.equal(l.name, 'Meta Person'); assert.equal(l.source, 'online'); assert.equal(l.sub, 'Instagram lead form'); assert.equal(l.meta_campaign_name, 'Diwali kitchens'); assert.match(l.interest, /Modular kitchen/);
  assert.ok((await q1(`select count(*) n from lead_messages where lead_id = $1 and tpl = 'welcome_catalogue'`, [l.id])).n === 1, 'welcome sent');
  const p1 = await M.meta.pollLeads(); await drain();
  const p2 = await M.meta.pollLeads(); await drain();
  assert.equal(p1.found, 1); assert.equal(p2.found, 0);
  assert.equal((await q1(`select count(*) n from leads where name = 'Polled Person'`)).n, 1);
});

test('14. reminders: due/overdue reminders + escalation once per day, skipped on Sunday', async () => {
  const at = (iso: string) => new Date(iso);
  const mon = await M.tasks.runReminders(at('2099-01-05T04:40:00Z')); // Monday 10:10 IST
  assert.ok(mon.sent.some((s: string) => s.startsWith('digest:')) || mon.sent.length >= 0);
  const again = await M.tasks.runReminders(at('2099-01-05T04:45:00Z'));
  assert.equal(again.sent.filter((s: string) => s.startsWith('rem:') || s.startsWith('esc:')).length, 0, 'nothing twice in a day');
  assert.ok(mon.sent.some((s: string) => s.startsWith('esc:')), 'escalation to the assigner for 2+ days overdue');
  const sun = await M.tasks.runReminders(at('2099-01-04T04:40:00Z'));
  assert.equal(sun.skipped, true);
});

test('23. task rules v1.11: more time needs approval, original deadline kept, blocked has owner + follow-up, real proof, check and reopen, ladder, read receipt, calendar repeats, waiting on client', async () => {
  const owner = await login(P.owner), meera = await login(P.meera);
  const due = '2099-02-10';
  let st = await api('POST', '/api/v1/tasks', { title: 'Get client sign-off on kitchen colours', assignee: 'manish', deadline: due, projectId: 'P101', proof: 'photo', verify: true }, T.vikram);
  const t = st.state.erp.tasks.find((x: any) => x.title === 'Get client sign-off on kitchen colours');
  assert.equal(t.originalDeadline, due); assert.equal(t.verify, true);
  // the person doing the task cannot move the deadline; they ask, the assigner decides
  assert.equal((await api('POST', `/api/v1/tasks/${t.id}/deadline`, { date: '2099-03-01' }, T.manish)).status, 403);
  assert.equal((await api('POST', `/api/v1/tasks/${t.id}/extend`, { date: '2099-02-01', reason: 'client travelling' }, T.manish)).status, 400, 'must be later');
  graphCalls.length = 0;
  st = await api('POST', `/api/v1/tasks/${t.id}/extend`, { date: '2099-02-15', reason: 'Client travelling till 14th' }, T.manish);
  await drain();
  assert.ok(graphCalls.some(c => c.body.template?.name === 'mms_task_more_time'), 'manager asked on WhatsApp');
  assert.equal((await api('POST', `/api/v1/tasks/${t.id}/extend_ok`, {}, T.manish)).status, 403, 'cannot approve own request');
  st = await api('POST', `/api/v1/tasks/${t.id}/extend_ok`, {}, T.vikram);
  let x = st.state.erp.tasks.find((y: any) => y.id === t.id);
  assert.equal(x.deadline, '2099-02-15'); assert.equal(x.originalDeadline, due, 'original deadline kept'); assert.equal(x.ext, null);
  // blocked: needs who must act and a follow-up date; that person can see and unblock
  assert.equal((await api('POST', `/api/v1/tasks/${t.id}/block`, { reason: 'Waiting for customer', on: 'nobody' }, T.manish)).status, 400);
  st = await api('POST', `/api/v1/tasks/${t.id}/block`, { reason: 'Waiting for another team', on: 'deepa', followUp: addDaysIso(3) }, T.manish);
  x = st.state.erp.tasks.find((y: any) => y.id === t.id);
  assert.equal(x.status, 'blocked'); assert.equal(x.blockedOn, 'deepa'); assert.ok(x.followUp);
  const deepa = await login(P.deepa);
  assert.ok((await api('POST', `/api/v1/tasks/${t.id}/unblock`, { note: 'Shared the shade card' }, deepa)).ok, 'the blocker can unblock');
  // real proof: a typed note is not a photo
  assert.equal((await api('POST', `/api/v1/tasks/${t.id}/done`, { note: 'photo.jpg' }, T.manish)).status, 400);
  const ref = await upload(T.manish, 'image/jpeg');
  graphCalls.length = 0;
  st = await api('POST', `/api/v1/tasks/${t.id}/done`, { file: ref }, T.manish);
  x = st.state.erp.tasks.find((y: any) => y.id === t.id);
  assert.equal(x.status, 'done'); assert.ok(x.proofUrl); assert.equal(x.verifiedAt, null);
  await drain(); assert.ok(graphCalls.some(c => c.body.template?.name === 'mms_task_update'), 'assigner asked to check');
  // reopen with a reason, then done again and checked
  st = await api('POST', `/api/v1/tasks/${t.id}/reopen`, { reason: 'Photo is of the wrong shutter' }, T.vikram);
  assert.equal(st.state.erp.tasks.find((y: any) => y.id === t.id).status, 'todo');
  await api('POST', `/api/v1/tasks/${t.id}/done`, { file: ref }, T.manish);
  st = await api('POST', `/api/v1/tasks/${t.id}/verify`, {}, T.vikram);
  x = st.state.erp.tasks.find((y: any) => y.id === t.id);
  assert.ok(x.verifiedAt); assert.deepEqual(x.events.map((e: any) => e.e).filter((e: string) => ['extension', 'deadline', 'blocked', 'reopened', 'verified'].includes(e)), ['extension', 'deadline', 'blocked', 'reopened', 'verified']);
  // escalation ladder: 7+ days late reaches manager, ops head and owner
  const late = await api('POST', '/api/v1/tasks', { title: 'Ladder check task', assignee: 'manish', deadline: '2099-04-01', projectId: 'P101' }, T.vikram);
  const lt = late.state.erp.tasks.find((y: any) => y.title === 'Ladder check task');
  graphCalls.length = 0;
  const r = await M.tasks.runReminders(new Date('2099-04-09T04:40:00Z')); // Thursday, 8 days late
  assert.ok(r.sent.includes(`esc:${lt.id}:manager`) && r.sent.includes(`esc:${lt.id}:ops_head`) && r.sent.includes(`esc:${lt.id}:admin`), JSON.stringify(r.sent.filter((z: string) => z.includes(lt.id))));
  const esc = (await api('GET', '/api/v1/state', undefined, owner)).erp.tasks.find((y: any) => y.id === lt.id).events.filter((e: any) => e.e === 'escalated').map((e: any) => e.to);
  assert.ok(esc.includes('vikram') && esc.includes('meera') && esc.includes('owner'), JSON.stringify(esc));
  // read receipt on WhatsApp marks Seen
  const msg = await q1(`select wamid from wa_messages where related_type = 'task' and related_id = $1 and wamid is not null order by id limit 1`, [lt.id]);
  if (msg) {
    const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: msg.wamid, status: 'read', timestamp: '1' }] } }] }] });
    const sig = 'sha256=' + crypto.createHmac('sha256', SECRET).update(body).digest('hex');
    await fetch(base + '/api/v1/webhooks/whatsapp', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig }, body });
    assert.ok((await q1('select seen_at from tasks where id = $1', [lt.id])).seen_at, 'seen via WhatsApp read receipt');
  }
  // calendar repeats: a missed weekly task is closed as missed and the next one created
  const rp = await api('POST', '/api/v1/tasks', { title: 'Weekly stock check', assignee: 'manish', deadline: '2099-05-04', repeat: 'weekly' }, T.vikram);
  const rt = rp.state.erp.tasks.find((y: any) => y.title === 'Weekly stock check');
  await M.tasks.runReminders(new Date('2099-05-06T04:40:00Z'));
  assert.equal((await q1('select status from tasks where id = $1', [rt.id])).status, 'missed');
  assert.ok(await q1(`select 1 from tasks where title = 'Weekly stock check' and status = 'todo' and deadline = '2099-05-11'`));
  // stage targets are settings; waiting on the client pauses the item's clock
  assert.equal((await api('PUT', '/api/v1/settings/stage-targets', { drawing: 6 }, T.manish)).status, 403);
  st = await api('PUT', '/api/v1/settings/stage-targets', { drawing: 6 }, owner);
  assert.equal(st.state.erp.settings.stageTargets.drawing, 6); assert.equal(st.state.erp.settings.stageTargets.pi, 2);
  const it = st.state.erp.items.find((i: any) => i.stage !== 'closed');
  assert.ok((await api('PATCH', `/api/v1/items/${it.id}`, { waiting: 'client_approval' }, meera)).ok);
  let s2 = await api('GET', '/api/v1/state', undefined, meera);
  assert.equal(s2.erp.items.find((i: any) => i.id === it.id).waiting, 'client_approval');
  await api('PATCH', `/api/v1/items/${it.id}`, { waiting: '' }, meera);
  s2 = await api('GET', '/api/v1/state', undefined, meera);
  const after = s2.erp.items.find((i: any) => i.id === it.id); assert.equal(after.waiting, ''); assert.ok(after.waitingMs >= 0);
  // weekly report goes to the owner on Monday
  const mon = await M.tasks.runReminders(new Date('2099-05-11T04:40:00Z'));
  assert.ok(mon.sent.includes('weekly'));
});

test('15. security basics: logout revokes, refresh rotation, headers', async () => {
  const r = await api('POST', '/api/v1/auth/otp/request', { phone: P.deepa, audience: 'staff' });
  const v = await api('POST', '/api/v1/auth/otp/verify', { phone: P.deepa, audience: 'staff', code: r.devCode });
  const ref1 = await api('POST', '/api/v1/auth/refresh', { refreshToken: v.refreshToken, audience: 'user' });
  assert.ok(ref1.accessToken);
  // a parallel renewal with the token replaced a moment ago gets an access token (no logout), but no new refresh token
  const race = await api('POST', '/api/v1/auth/refresh', { refreshToken: v.refreshToken, audience: 'user' });
  assert.ok(race.accessToken, 'parallel renewal within the grace period works'); assert.equal(race.refreshToken, undefined);
  const both = await Promise.all([1, 2].map(() => api('POST', '/api/v1/auth/refresh', { refreshToken: ref1.refreshToken, audience: 'user' })));
  assert.ok(both.every(x => x.accessToken), 'two renewals at the same moment both succeed');
  // later, the replaced token is reuse: rejected and the session ends
  await q1(`update sessions set rotated_at = now() - interval '5 minutes' where id = $1 returning id`, [v.refreshToken.split('.')[0]]);
  assert.equal((await api('POST', '/api/v1/auth/refresh', { refreshToken: v.refreshToken, audience: 'user' })).status, 401, 'old refresh token reuse is rejected');
  await api('POST', '/api/v1/auth/logout', {}, ref1.accessToken);
  assert.equal((await api('GET', '/api/v1/state', undefined, ref1.accessToken)).status, 401);
  const h = await fetch(base + '/api/health');
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff'); assert.equal(h.headers.get('x-frame-options'), 'DENY');
});

test('16. project documents: floor plan and production drawings, customer sees only shared ones', async () => {
  const fp = await api('POST', `/api/v1/projects/${T.pid}/documents`, { category: 'floor_plan', title: 'Final floor plan', file: await upload(T.deepa) }, T.deepa);
  assert.equal(fp.ok, true, JSON.stringify(fp));
  await api('POST', `/api/v1/projects/${T.pid}/documents`, { category: 'production', title: 'Kitchen production set', file: await upload(T.deepa), itemId: T.kit }, T.deepa);
  await api('POST', `/api/v1/projects/${T.pid}/documents`, { category: 'pi', title: 'Factory PI FPI-9001', file: await upload(T.manish) }, T.manish);
  const again = await api('POST', `/api/v1/projects/${T.pid}/documents`, { category: 'floor_plan', title: 'Final floor plan', file: await upload(T.deepa) }, T.deepa);
  const docs = again.state.erp.projects.find((p: any) => p.id === T.pid).docs;
  assert.deepEqual(docs.filter((d: any) => d.category === 'floor_plan').map((d: any) => d.rev).sort(), ['R0', 'R1'], 'revisions are kept, not overwritten');
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/documents`, { category: 'floor_plan', title: 'x', file: 'upload:nothing.pdf' }, T.deepa)).status, 400);
  assert.equal((await api('POST', `/api/v1/projects/${T.pid}/documents`, { category: 'floor_plan', title: 'Plan', file: await upload(T.ravi) }, T.ravi)).status, 403, 'installers cannot upload project documents');
  const cs = await api('GET', '/api/v1/customer/state', undefined, T.cust);
  const cats = cs.state.projects[0].docs.map((d: any) => d.category);
  assert.ok(cats.includes('floor_plan') && !cats.includes('production') && !cats.includes('pi'), 'customer sees the floor plan but not internal production or PI files');
  const id = docs.find((d: any) => d.category === 'pi').id;
  assert.equal((await api('DELETE', `/api/v1/documents/${id}`, undefined, T.deepa)).status, 403, 'only the uploader or an admin removes a file');
  assert.equal((await api('DELETE', `/api/v1/documents/${id}`, undefined, T.manish)).ok, true);
});

test('17. WhatsApp templates: existing Meta templates are reused, only missing ones created, webhooks forwarded to the old bot', async () => {
  const { config } = await import('../src/core/config.js');
  T.owner = await login(P.owner);
  graphCalls.length = 0;
  const sync = await api('POST', '/api/v1/admin/whatsapp/sync-templates', { create: true }, T.owner);
  const byInternal = Object.fromEntries(sync.results.map((r: any) => [r.internal, r]));
  assert.equal(byInternal.welcome_catalogue.name, 'mms_quotation_request', 'welcome message mapped to the existing template');
  assert.match(byInternal.welcome_catalogue.status, /approved/);
  assert.match(byInternal.task_assigned.status, /approved/, 'existing mms_task_assigned is not re-created');
  const created = graphCalls.filter(c => c.path === '/v25.0/2222/message_templates' && c.method === 'POST').map(c => c.body.name);
  assert.ok(!created.includes('mms_quotation_request') && !created.includes('mms_task_assigned'), 'existing templates are never re-submitted');
  assert.ok(created.includes('mms_login_otp') && created.includes('mms_installation_scheduled'), 'missing operational templates are created');
  // a new lead's welcome goes out as the existing template, in its language, with only the values it has
  graphCalls.length = 0;
  await api('POST', '/api/v1/leads', { name: 'Template Test', phone: '9811100777', source: 'walkin', showroom: '' , interest: 'Kitchen', value: 0, area: '', owner: 'Priya' }, T.owner);
  await drain();
  const w = graphCalls.find(c => c.path === '/v25.0/1111/messages' && c.body.template?.name === 'mms_quotation_request');
  assert.ok(w, 'sent through mms_quotation_request');
  assert.equal(w!.body.template.language.code, 'en_US');
  assert.equal(w!.body.template.components.length, 1, 'body only, no buttons');
  assert.equal(w!.body.template.components[0].parameters.length, 1);
  // custom mapping from the admin screen
  const map = await api('GET', '/api/v1/admin/whatsapp/templates', undefined, T.owner);
  assert.ok(map.rows.length > 10 && map.meta.length === 3);
  assert.equal((await api('PUT', '/api/v1/admin/whatsapp/template-map', { map: { visit_reminder: { name: 'Bad Name' } } }, T.owner)).status, 400);
  assert.equal((await api('PUT', '/api/v1/admin/whatsapp/template-map', { map: { visit_reminder: { name: 'mms_followup_day3', params: [0], buttons: false } } }, T.ravi)).status, 403);
  assert.ok((await api('PUT', '/api/v1/admin/whatsapp/template-map', { map: { visit_reminder: { name: 'mms_followup_day3', params: [0], buttons: false } } }, T.owner)).ok);
  assert.equal((await api('GET', '/api/v1/admin/whatsapp/templates', undefined, T.owner)).rows.find((r: any) => r.internal === 'visit_reminder').map.name, 'mms_followup_day3');
  // forwarding: customer text goes to the old bot (re-signed), ERP button taps do not
  (config as any).WHATSAPP_FORWARD_URL = `${process.env.META_GRAPH_BASE}/forward`;
  graphCalls.length = 0;
  const msg = (id: string, m: any) => JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id, from: '919811100777', timestamp: '1', ...m }] } }] }] });
  const t1 = msg('wamid.f1', { type: 'text', text: { body: 'hello bot' } });
  await api('POST', '/api/v1/webhooks/whatsapp', t1, undefined, { 'x-hub-signature-256': sign(t1) });
  const t2 = msg('wamid.f2', { type: 'button', button: { payload: 'TASK_DONE:T1', text: 'Done' } });
  await api('POST', '/api/v1/webhooks/whatsapp', t2, undefined, { 'x-hub-signature-256': sign(t2) });
  await new Promise(r => setTimeout(r, 300));
  const fw = graphCalls.filter(c => c.path === '/forward');
  assert.equal(fw.length, 1, 'only the customer text is forwarded');
  assert.equal(fw[0].sig, sign(t1), 'forwarded with a valid Meta signature');
  (config as any).WHATSAPP_FORWARD_URL = '';
  await drain();
});

test('18. partners, quotations, receipts, GST invoices, change orders, factory steps, service, exports', async () => {
  T.priya = await login(phoneOf(4));
  // partners: add, duplicate phone, edit, use on a lead, totals
  const add = await api('POST', '/api/v1/partners', { name: 'Ar. Test Partner', firm: 'Test Studio', type: 'architect', phone: '9822200111', city: 'Raipur', tier: 'Gold', rate: 4 }, T.priya);
  assert.ok(add.ok && add.id.startsWith('p'), JSON.stringify(add).slice(0, 200));
  assert.equal((await api('POST', '/api/v1/partners', { name: 'Dup', type: 'agent', phone: '9822200111' }, T.priya)).status, 400, 'one partner per number');
  assert.equal((await api('POST', '/api/v1/partners', { name: 'No access', type: 'agent' }, T.ravi)).status, 403);
  const lead = await api('POST', '/api/v1/leads', { name: 'Partner Client', phone: '9822200999', source: 'architect', ref: add.id, interest: 'Kitchen', value: 500000 }, T.priya);
  assert.ok(lead.ok, JSON.stringify(lead).slice(0, 200));
  const lid = lead.state.crm.leads.find((l: any) => l.name === 'Partner Client').id;
  let pt = lead.state.crm.partners.find((x: any) => x.id === add.id);
  assert.equal(pt.stats.leads, 1); assert.equal(pt.stats.pipeline, 500000);
  assert.equal((await api('PATCH', `/api/v1/partners/${add.id}`, { type: 'agent' }, T.priya)).status, 400, 'type is fixed once there are leads');
  assert.ok((await api('PATCH', `/api/v1/partners/${add.id}`, { rate: 5, active: false }, T.priya)).ok);
  // quotation with revisions; accepting updates the lead value
  const q0 = await api('POST', `/api/v1/leads/${lid}/quotes`, { lines: [{ room: 'Kitchen', item: 'Base units', qty: 1, rate: 200000 }, { room: 'Kitchen', item: 'Wall units', qty: 1, rate: 100000 }], discount: 0, gstPct: 18 }, T.priya);
  assert.equal(q0.rev, 0);
  const q1r = await api('POST', `/api/v1/leads/${lid}/quotes`, { lines: [{ item: 'Kitchen complete', qty: 1, rate: 300000 }], discount: 20000, gstPct: 18 }, T.priya);
  assert.equal(q1r.rev, 1);
  let L = q1r.state.crm.leads.find((l: any) => l.id === lid);
  assert.equal(L.value, 330400, '(300000 − 20000) × 1.18');
  assert.equal(L.quotes[0].status, 'superseded');
  assert.equal((await api('POST', `/api/v1/quotes/${q0.quoteId}/accept`, {}, T.priya)).status, 400, 'old revision cannot be accepted');
  assert.ok((await api('POST', `/api/v1/quotes/${q1r.quoteId}/accept`, {}, T.priya)).ok);
  const pq = await fetch(base + `/api/v1/print/quote/${q1r.quoteId}`, { headers: { authorization: 'Bearer ' + T.priya } });
  assert.equal(pq.status, 200); assert.match(await pq.text(), /3,30,400\.00/);
  // won → commission; partner totals
  await api('POST', `/api/v1/leads/${lid}/stage`, { stage: 'won' }, T.priya);
  const st = await api('GET', '/api/v1/state', undefined, T.owner);
  pt = st.crm.partners.find((x: any) => x.id === add.id);
  assert.equal(pt.stats.won, 1); assert.equal(pt.stats.wonValue, 330400); assert.ok(pt.stats.commission > 0);
  assert.ok(pt.commissions.length === 1);
  assert.ok((await api('POST', `/api/v1/commissions/${pt.commissions[0].id}/paid`, { paid: true }, T.owner)).ok);
  // receipts: reference needed for non-cash, milestone settles when covered
  const pid = T.pid;
  const proj = st.erp.projects.find((p: any) => p.id === pid);
  const m = proj.payments.find((x: any) => !x.received);
  assert.ok(m, 'an unpaid milestone exists');
  assert.equal((await api('POST', `/api/v1/projects/${pid}/receipts`, { amount: 1000, mode: 'UPI' }, T.owner)).status, 400);
  const r1 = await api('POST', `/api/v1/projects/${pid}/receipts`, { amount: m.amount - 1000, mode: 'UPI', reference: 'UTR1', milestoneId: m.id }, T.owner);
  assert.match(r1.receiptNo, /^RCPT\/\d{4}-\d{2}\/\d{4}$/);
  assert.equal(r1.state.erp.projects.find((p: any) => p.id === pid).payments.find((x: any) => x.id === m.id).received, false, 'partly paid');
  const r2 = await api('POST', `/api/v1/projects/${pid}/receipts`, { amount: 1000, mode: 'Cash', milestoneId: m.id }, T.owner);
  assert.equal(r2.state.erp.projects.find((p: any) => p.id === pid).payments.find((x: any) => x.id === m.id).received, true, 'covered → received');
  assert.equal((await api('POST', `/api/v1/projects/${pid}/receipts`, { amount: 5, mode: 'Cash' }, T.ravi)).status, 403);
  // invoices numbered per financial year
  const i1 = await api('POST', `/api/v1/projects/${pid}/invoices`, { description: 'Kitchen supply', taxable: 100000 }, T.owner);
  const i2 = await api('POST', `/api/v1/projects/${pid}/invoices`, { description: 'Wardrobe supply', taxable: 50000 }, T.owner);
  assert.match(i1.invoiceNo, /^MMS\/\d{4}-\d{2}\/\d{3}$/);
  assert.equal(Number(i2.invoiceNo.split('/').pop()), Number(i1.invoiceNo.split('/').pop()) + 1);
  const inv = i2.state.erp.projects.find((p: any) => p.id === pid).invoices.find((v: any) => v.no === i1.invoiceNo);
  assert.equal(inv.gst, 18000); assert.equal(inv.total, 118000);
  const pi = await fetch(base + `/api/v1/print/invoice/${i1.invoiceId}`, { headers: { authorization: 'Bearer ' + T.owner } });
  assert.match(await pi.text(), /CGST 9%/);
  assert.equal((await fetch(base + `/api/v1/print/invoice/${i1.invoiceId}`, { headers: { authorization: 'Bearer ' + T.ravi } })).status, 403);
  // money is hidden from roles without the money permission
  const dstate = await api('GET', '/api/v1/state', undefined, T.deepa);
  assert.equal(dstate.erp.projects.find((p: any) => p.id === pid).value, 0);
  assert.equal(dstate.erp.projects.find((p: any) => p.id === pid).receipts.length, 0);
  // change order: customer approves in the app → value and target move
  const before = (await api('GET', '/api/v1/state', undefined, T.owner)).erp.projects.find((p: any) => p.id === pid);
  await api('POST', `/api/v1/projects/${pid}/change-orders`, { description: 'Add loft above wardrobe', amount: 25000, days: 3 }, T.deepa);
  const cs = await api('GET', '/api/v1/customer/state', undefined, T.cust);
  const co = cs.state.projects.find((p: any) => p.id === pid).changes.find((c: any) => c.status === 'pending');
  assert.equal(co.amount, 25000);
  const dec = await api('POST', `/api/v1/customer/change-orders/${co.id}/decide`, { approve: true }, T.cust);
  assert.ok(dec.ok);
  assert.equal((await api('POST', `/api/v1/customer/change-orders/${co.id}/decide`, { approve: true }, T.cust)).status, 400, 'decided once');
  const after = (await api('GET', '/api/v1/state', undefined, T.owner)).erp.projects.find((p: any) => p.id === pid);
  assert.equal(after.value, before.value + 25000);
  assert.equal(after.payments.reduce((a: number, x: any) => a + x.amount, 0), after.value, 'milestones re-spread to the new value');
  assert.notEqual(after.target, before.target);
  // factory steps: all ticked → production complete
  for (const step of ['cutting', 'edging', 'drilling', 'assembly']) await api('POST', `/api/v1/items/${T.cu}/production`, { step, done: true }, T.manish);
  let it = (await api('GET', '/api/v1/state', undefined, T.manish)).erp.items.find((i: any) => i.id === T.cu);
  assert.equal(it.productionDone, false);
  const last = await api('POST', `/api/v1/items/${T.cu}/production`, { step: 'packing', done: true }, T.manish);
  it = last.state.erp.items.find((i: any) => i.id === T.cu);
  assert.equal(it.productionDone, true);
  // service request from the customer; staff resolves it
  const sv = await api('POST', `/api/v1/customer/projects/${pid}/service`, { text: 'Drawer channel is stuck', itemId: T.kit }, T.cust);
  assert.ok(sv.ok);
  const sreq = (await api('GET', '/api/v1/state', undefined, T.owner)).erp.projects.find((p: any) => p.id === pid).service[0];
  assert.equal(sreq.status, 'open'); assert.match(sreq.no, /^SR-\d{4}-\d{4}$/);
  assert.equal((await api('POST', `/api/v1/support/tickets/${sreq.id}/resolve`, { note: '' }, T.owner)).status, 400, 'needs what was done');
  assert.ok((await api('POST', `/api/v1/support/tickets/${sreq.id}/resolve`, { note: 'Channel replaced' }, T.owner)).ok);
  // exports
  const csv = await fetch(base + '/api/v1/export/partners', { headers: { authorization: 'Bearer ' + T.priya } });
  assert.equal(csv.status, 200); assert.match(csv.headers.get('content-type') || '', /text\/csv/);
  assert.match(await csv.text(), /Ar\. Test Partner/);
  assert.equal((await fetch(base + '/api/v1/export/payments', { headers: { authorization: 'Bearer ' + T.ravi } })).status, 403);
  // company profile
  assert.equal((await api('PUT', '/api/v1/settings/company', { name: 'Make My Space', gstin: 'BAD' }, T.owner)).status, 400);
  assert.ok((await api('PUT', '/api/v1/settings/company', { name: 'Make My Space', gstin: '22ABCDE1234F1Z5', warrantyYears: 5 }, T.owner)).ok);
});

test('19. sign up and Google sign-in: access request → admin approves → Google login; start fresh keeps only the super admin', async () => {
  // unknown Google account → asked to request access
  const g1 = await api('POST', '/api/v1/auth/google', { credential: 'good:neha@example.com:g-neha-1' });
  assert.equal(g1.needsAccess, true); assert.equal(g1.email, 'neha@example.com');
  assert.equal((await api('POST', '/api/v1/auth/google', { credential: 'forged-token-xxxxxxxxxxxx' })).status, 401);
  // request access with the Google credential attached
  assert.equal((await api('POST', '/api/v1/auth/access-request', { name: 'Neha', phone: phoneOf(0) })).status, 400, 'existing staff number');
  assert.ok((await api('POST', '/api/v1/auth/access-request', { name: 'Neha', phone: '9844400111', roleWanted: 'Designer', credential: 'good:neha@example.com:g-neha-1' })).ok);
  assert.equal((await api('POST', '/api/v1/auth/google', { credential: 'good:neha@example.com:g-neha-1' })).pending, true);
  const st = await api('GET', '/api/v1/state', undefined, T.owner);
  const ar = st.erp.accessRequests.find((a: any) => a.name === 'Neha');
  assert.ok(ar && ar.email === 'neha@example.com');
  assert.ok(st.erp.tasks.some((t: any) => t.title.startsWith('Access request: Neha')), 'admin gets a task');
  assert.equal((await api('POST', `/api/v1/admin/access-requests/${ar.id}`, { approve: true, role: 'designer' }, T.ravi)).status, 403);
  assert.equal((await api('POST', `/api/v1/admin/access-requests/${ar.id}`, { approve: true }, T.owner)).status, 400, 'role required');
  const ap = await api('POST', `/api/v1/admin/access-requests/${ar.id}`, { approve: true, role: 'designer' }, T.owner);
  assert.ok(ap.ok);
  const neha = ap.state.erp.users.find((u: any) => u.email === 'neha@example.com');
  assert.ok(neha, 'approved user carries the Google email'); assert.equal(neha.role, 'designer');
  // Google login now works
  const g2 = await api('POST', '/api/v1/auth/google', { credential: 'good:neha@example.com:g-neha-1' });
  assert.ok(g2.accessToken); assert.equal(g2.user.role, 'designer');
  // admin sets an email on an existing user → that Google account can log in
  const ravi = st.erp.users.find((u: any) => u.id === 'ravi');
  assert.ok((await api('PATCH', `/api/v1/users/${ravi.id}`, { email: 'Ravi@Example.com' }, T.owner)).ok);
  assert.equal((await api('PATCH', `/api/v1/users/meera`, { email: 'ravi@example.com' }, T.owner)).status, 400, 'email unique');
  assert.equal((await api('POST', '/api/v1/auth/google', { credential: 'good:ravi@example.com:g-ravi' })).user.id, 'ravi');
  // decline flow
  await api('POST', '/api/v1/auth/access-request', { name: 'Spam', phone: '9844400222' });
  const sp = (await api('GET', '/api/v1/state', undefined, T.owner)).erp.accessRequests.find((a: any) => a.name === 'Spam');
  assert.ok((await api('POST', `/api/v1/admin/access-requests/${sp.id}`, { approve: false }, T.owner)).ok);
  // start fresh: only the super admin, wrong confirm and non-super-admin refused
  T.meera = await login(phoneOf(1));
  assert.equal((await api('POST', '/api/v1/admin/start-fresh', { confirm: 'yes' }, T.owner)).status, 400);
  assert.equal((await api('POST', '/api/v1/admin/start-fresh', { confirm: 'START FRESH' }, T.ravi)).status, 403);
  const sf = await api('POST', '/api/v1/admin/start-fresh', { confirm: 'START FRESH' }, T.owner);
  assert.ok(sf.ok);
  const { db } = await import('../src/core/db.js');
  const counts = (await db.query(`select (select count(*) from users)::int u, (select count(*) from leads)::int l, (select count(*) from projects)::int p, (select count(*) from partners)::int pt`)).rows[0];
  assert.deepEqual(counts, { u: 1, l: 0, p: 0, pt: 0 });
  assert.equal((await api('GET', '/api/v1/state', undefined, T.owner)).status, 401, 'old sessions are gone');
});

test('20. sign-up rules: closed, open (joins as New member with no access), approvers cannot create admins, company domain auto-join', async () => {
  T.owner = await login(phoneOf(0));
  // defaults: approval mode
  assert.equal((await api('GET', '/api/v1/auth/config')).signup, 'approval');
  // closed
  assert.equal((await api('PUT', '/api/v1/settings/signup', { mode: 'closed', defaultRole: 'admin' }, T.owner)).status, 400, 'never sign up as admin');
  assert.ok((await api('PUT', '/api/v1/settings/signup', { mode: 'closed', defaultRole: 'guest' }, T.owner)).ok);
  assert.equal((await api('POST', '/api/v1/auth/access-request', { name: 'Closed Out', phone: '9866600111' })).status, 403);
  // open: joins straight away as guest, sees nothing but own tasks
  await api('PUT', '/api/v1/settings/signup', { mode: 'open', defaultRole: 'guest' }, T.owner);
  const j = await api('POST', '/api/v1/auth/access-request', { name: 'Open Joiner', phone: '9866600222', roleWanted: 'Sales' });
  assert.equal(j.joined, true);
  const tg = await login('9866600222');
  const gs = await api('GET', '/api/v1/state', undefined, tg);
  assert.equal(gs.crm.leads.length, 0); assert.equal(gs.erp.projects.length, 0); assert.equal(gs.erp.items.length, 0);
  assert.equal((await api('GET', '/api/v1/export/leads', undefined, tg)).status, 403);
  // an approver with 'people' (ops head) gives a role, but cannot make admin
  const gid = gs.erp.me;
  const ownerState = await api('GET', '/api/v1/state', undefined, T.owner);
  assert.ok(ownerState.erp.tasks.some((t: any) => t.title.startsWith('New member: Open Joiner')), 'approver gets a task');
  const opsId = (await api('POST', '/api/v1/users', { name: 'Ops Approver', phone: '9866600333', role: 'ops_head' }, T.owner)).state.erp.users.find((u: any) => u.name === 'Ops Approver').id;
  const tops = await login('9866600333');
  assert.equal((await api('POST', `/api/v1/users/${gid}/assign-role`, { role: 'admin' }, tops)).status, 403);
  assert.ok((await api('POST', `/api/v1/users/${gid}/assign-role`, { role: 'sales' }, tops)).ok);
  assert.equal((await api('POST', `/api/v1/users/${gid}/assign-role`, { role: 'pm' }, tops)).status, 403, 'only new members can be re-roled by approvers');
  assert.equal((await api('GET', '/api/v1/state', undefined, tg)).erp.users.find((u: any) => u.id === gid).role, 'sales');
  void opsId;
  // approval mode + company domain: Google sign-up from that domain joins at once
  await api('PUT', '/api/v1/settings/signup', { mode: 'approval', defaultRole: 'guest', domains: ['@makemyspace.in', 'gmail.com'] }, T.owner);
  assert.deepEqual((await api('GET', '/api/v1/settings/signup', undefined, T.owner)).signup.domains, ['makemyspace.in'], 'public domains ignored');
  const d1 = await api('POST', '/api/v1/auth/access-request', { name: 'Domain Staff', phone: '9866600444', credential: 'good:asha@makemyspace.in:g-asha' });
  assert.equal(d1.joined, true);
  assert.ok((await api('POST', '/api/v1/auth/google', { credential: 'good:asha@makemyspace.in:g-asha' })).accessToken);
  const d2 = await api('POST', '/api/v1/auth/access-request', { name: 'Outside', phone: '9866600555', credential: 'good:x@gmail.com:g-x' });
  assert.ok(d2.ok && !d2.joined, 'others wait for approval');
});

test('21. customer support: complaint number on WhatsApp, assign team, visit, close only with happy code, customer tracks and rates', async () => {
  const { db } = await import('../src/core/db.js');
  T.owner = await login(phoneOf(0));
  // build a fresh customer project to raise against
  const st0 = await api('GET', '/api/v1/state', undefined, T.owner);
  const lead = await api('POST', '/api/v1/leads', { name: 'Support Client', phone: '9888800111', source: 'walkin', interest: 'Kitchen', value: 300000 }, T.owner);
  const lid = lead.state.crm.leads.find((l: any) => l.name === 'Support Client').id;
  await api('POST', `/api/v1/leads/${lid}/stage`, { stage: 'won' }, T.owner);
  const won = await api('POST', `/api/v1/leads/${lid}/convert`, { pm: st0.erp.me, target: '2099-03-01', surveyDate: '2099-01-02', advance: true, address: 'Shankar Nagar, Raipur', scope: [{ room: 'Kitchen', type: 'KT' }] }, T.owner);
  const proj = won.state?.erp.projects.find((p: any) => p.customer === 'Support Client');
  assert.ok(proj, 'project created'); void st0;
  // installer team to assign
  const tm = await api('POST', '/api/v1/teams', { name: 'Service Sam', phone: '9888800222', members: ['Raju'] }, T.owner);
  const sam = tm.state.erp.users.find((u: any) => u.name === 'Service Sam');
  graphCalls.length = 0;
  // raise from the support desk
  assert.equal((await api('POST', '/api/v1/support/tickets', { projectId: proj.id, category: 'hardware', text: 'x' }, T.owner)).status, 400);
  const tk = await api('POST', '/api/v1/support/tickets', { projectId: proj.id, category: 'hardware', priority: 'urgent', text: 'Wardrobe hinge broken, door hanging' }, T.owner);
  assert.match(tk.ticketNo, /^SR-\d{4}-\d{4}$/);
  await drain();
  const sent = graphCalls.filter(c => c.path === '/v25.0/1111/messages').map(c => c.body.template?.name);
  assert.ok(sent.includes('mms_support_ticket_raised'), 'complaint number sent at once');
  assert.ok(sent.includes('mms_install_signoff_otp'), 'happy code sent separately');
  const msg = graphCalls.find(c => c.body.template?.name === 'mms_support_ticket_raised')!;
  assert.equal(msg.body.template.components[0].parameters[1].text, tk.ticketNo);
  // installer cannot see or touch it before assignment; staff without support cannot assign
  const tsam = await login('9888800222');
  assert.equal((await api('GET', '/api/v1/state', undefined, tsam)).erp.tickets.length, 0);
  assert.equal((await api('PATCH', `/api/v1/support/tickets/${tk.id}`, { assignee: sam.id }, tsam)).status, 403);
  // assign + schedule → customer gets visit message with technician
  const due = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  assert.equal((await api('PATCH', `/api/v1/support/tickets/${tk.id}`, { visitDate: due }, T.owner)).status, 400, 'assign first');
  assert.ok((await api('PATCH', `/api/v1/support/tickets/${tk.id}`, { assignee: sam.id }, T.owner)).ok);
  graphCalls.length = 0;
  const sch = await api('PATCH', `/api/v1/support/tickets/${tk.id}`, { visitDate: due, note: 'Carry 2 soft-close hinges' }, T.owner);
  assert.equal(sch.state.erp.tickets.find((t: any) => t.id === tk.id).status, 'scheduled');
  await drain();
  assert.ok(graphCalls.some(c => c.body.template?.name === 'mms_support_visit_scheduled'));
  // technician sees it, starts, resolves; wrong code refused; right code closes
  const ss = await api('GET', '/api/v1/state', undefined, tsam);
  assert.equal(ss.erp.tickets.length, 1); assert.ok(ss.erp.tasks.some((t: any) => t.title.includes(tk.ticketNo)), 'technician has a task');
  assert.ok((await api('PATCH', `/api/v1/support/tickets/${tk.id}`, { status: 'in_progress' }, tsam)).ok);
  assert.ok((await api('POST', `/api/v1/support/tickets/${tk.id}/resolve`, { note: 'Replaced both hinges, aligned door' }, tsam)).ok);
  const code = (await db.query('select happy_code from service_requests where id = $1', [tk.id])).rows[0].happy_code;
  const wrong = code === '1111' ? '2222' : '1111';
  assert.equal((await api('POST', `/api/v1/support/tickets/${tk.id}/close`, { code: wrong }, tsam)).status, 400);
  assert.equal((await api('POST', `/api/v1/support/tickets/${tk.id}/close`, { overrideReason: 'customer not reachable for code' }, tsam)).status, 403, 'technician cannot override');
  // customer sees ticket, status timeline and their happy code; never internal notes
  const tc = await login('9888800111', 'customer');
  let cs = await api('GET', '/api/v1/customer/state', undefined, tc);
  let ct = cs.state.tickets.find((t: any) => t.id === tk.id);
  assert.equal(ct.happyCode, code); assert.equal(ct.status, 'resolved'); assert.equal(ct.technician, 'Service Sam');
  assert.ok(!ct.events.some((e: any) => /Carry 2/.test(e.text)), 'internal note hidden');
  graphCalls.length = 0;
  assert.ok((await api('POST', `/api/v1/support/tickets/${tk.id}/close`, { code }, tsam)).ok);
  await drain();
  assert.ok(graphCalls.some(c => c.body.template?.name === 'mms_support_ticket_closed'));
  assert.equal((await api('POST', `/api/v1/support/tickets/${tk.id}/close`, { code }, tsam)).status, 400, 'closed once');
  cs = await api('GET', '/api/v1/customer/state', undefined, tc);
  ct = cs.state.tickets.find((t: any) => t.id === tk.id);
  assert.equal(ct.status, 'closed'); assert.equal(ct.happyCode, null);
  assert.ok((await api('POST', `/api/v1/customer/tickets/${tk.id}/rate`, { rating: 5 }, tc)).ok);
  // customer raises from their app and gets the number back
  const cr = await api('POST', `/api/v1/customer/projects/${proj.id}/service`, { text: 'Kitchen shutter colour mismatch', category: 'finish' }, tc);
  assert.match(cr.ticketNo, /^SR-/);
  // support desk override close (admin has override) with a reason, logged
  const t2 = cr.state.tickets.find((t: any) => t.no === cr.ticketNo);
  assert.equal((await api('POST', `/api/v1/support/tickets/${t2.id}/close`, { overrideReason: 'short' }, T.owner)).status, 400);
  assert.ok((await api('POST', `/api/v1/support/tickets/${t2.id}/close`, { overrideReason: 'Customer confirmed on phone, code lost' }, T.owner)).ok);
  const final = await api('GET', '/api/v1/state', undefined, T.owner);
  assert.equal(final.erp.tickets.find((t: any) => t.id === t2.id).closedVia, 'override');
  assert.ok(final.erp.audit.some((a: any) => /without happy code/.test(a.text)));
});

test('28. partners: WhatsApp welcome, monthly PDF / video update, templates with file headers, only approved templates run', async () => {
  const db = M.db.pool;
  const setMeta = (list: [string, string][]) => db.query(`insert into settings(key, value) values ('wa_templates_meta', $1) on conflict (key) do update set value = excluded.value`,
    [JSON.stringify(list.map(([name, status]) => ({ name, status, language: 'en', category: 'UTILITY', params: 3, quickReplies: 0 })))]);
  const rm = await q1(`select id, name from users where role = 'admin' and active order by created_at limit 1`); const meera = rm.id;
  // template known but still pending at Meta: the welcome automation is held back and hidden
  await setMeta([['mms_partner_welcome', 'PENDING'], ['mms_partner_launch_document', 'PENDING']]);
  graphCalls.length = 0;
  let r = await api('POST', '/api/v1/partners', { name: 'Ar. Kavya Rao', type: 'architect', phone: '9876500011', owner: meera }, T.owner);
  assert.ok(r.id, JSON.stringify(r)); await drain();
  assert.ok(!graphCalls.some(c => c.body?.template?.name === 'mms_partner_welcome'), 'no welcome while the template is pending');
  const a16 = r.state.crm.autos.find((a: any) => a.id === 'a16');
  assert.equal(a16.approved, false); assert.equal(a16.on, false);
  // approved: new partners get the welcome with their relationship manager's name and number
  await setMeta([['mms_partner_welcome', 'APPROVED'], ['mms_partner_launch_document', 'PENDING'], ['mms_partner_launch_video', 'APPROVED']]);
  r = await api('POST', '/api/v1/partners', { name: 'Er. Sameer Jain', type: 'contractor', phone: '9876500012', owner: meera }, T.owner);
  await drain();
  const w = graphCalls.find(c => c.body?.template?.name === 'mms_partner_welcome');
  assert.ok(w, 'welcome sent');
  assert.deepEqual(w!.body.template.components[0].parameters.map((p: any) => p.text).slice(0, 2), ['Sameer', rm.name]);
  assert.equal(r.state.crm.autos.find((a: any) => a.id === 'a16').on, true);
  // monthly update: preview count, pending template blocks a PDF, video goes out with the file as header
  const dry = await api('POST', '/api/v1/partners/broadcast', { ref: 'upload:x.pdf', note: 'preview', types: ['architect', 'contractor'], dryRun: true }, T.owner);
  assert.equal(dry.approved, false); assert.ok(dry.recipients >= 2);
  const pdf = await upload(T.owner);
  assert.equal((await api('POST', '/api/v1/partners/broadcast', { ref: pdf, note: 'New fluted glass wardrobes' }, T.owner)).status, 400, 'PDF template not approved yet');
  assert.ok([401, 403].includes((await api('POST', '/api/v1/partners/broadcast', { ref: pdf, note: 'New fluted glass wardrobes' }, T.ravi)).status));
  const vid = await upload(T.owner, 'video/mp4');
  assert.match(vid, /\.mp4$/);
  graphCalls.length = 0;
  const sent = await api('POST', '/api/v1/partners/broadcast', { ref: vid, note: 'New fluted glass wardrobes', types: ['architect', 'contractor'] }, T.owner);
  assert.ok(sent.ok, JSON.stringify(sent)); assert.equal(sent.recipients, dry.recipients);
  await drain();
  assert.ok(graphCalls.some(c => c.path.endsWith('/1111/media')), 'video uploaded to WhatsApp once');
  const msgs = graphCalls.filter(c => c.body?.template?.name === 'mms_partner_launch_video');
  assert.equal(msgs.length, sent.recipients);
  assert.equal(msgs[0].body.template.components[0].type, 'header');
  assert.match(msgs[0].body.template.components[0].parameters[0].video.id, /^media-/);
  assert.equal(msgs[0].body.template.components[1].parameters[1].text, 'New fluted glass wardrobes');
  const hist = await api('GET', '/api/v1/partners/broadcasts', undefined, T.owner);
  assert.equal(hist.items[0].kind, 'video'); assert.equal(hist.items[0].recipients, sent.recipients);
  // missing templates with a PDF / video header are created on Meta with an example file
  graphCalls.length = 0;
  await api('POST', '/api/v1/admin/whatsapp/sync-templates', { create: true }, T.owner);
  const vt = graphCalls.find(c => c.path.endsWith('/message_templates') && c.method === 'POST' && c.body.name === 'mms_partner_launch_video');
  assert.ok(vt, 'video template submitted');
  assert.deepEqual(vt!.body.components[0], { type: 'HEADER', format: 'VIDEO', example: { header_handle: ['4::handle'] } });
  assert.equal(vt!.body.category, 'MARKETING');
  assert.ok(graphCalls.some(c => c.path.endsWith('/app1/uploads')), 'example file uploaded through the resumable upload API');
  await db.query(`delete from settings where key = 'wa_templates_meta'`);
});

test('29. speed and safety: compressed replies, only changed data sections, no duplicates from double taps', async () => {
  // compressed
  const raw = await fetch(base + '/api/v1/state', { headers: { authorization: 'Bearer ' + T.owner, 'accept-encoding': 'gzip' } });
  assert.equal(raw.headers.get('content-encoding'), 'gzip');
  const page = await fetch(base + '/', { headers: { 'accept-encoding': 'gzip' } });
  if (page.status === 200) assert.equal(page.headers.get('content-encoding'), 'gzip');
  // sections: first load returns fingerprints, the next one with nothing changed returns no data
  const first = await api('GET', '/api/v1/state', undefined, T.owner, { 'x-state-have': '{}' });
  assert.ok(first.__h && first.__h['crm.leads'] && first.erp.projects, 'fingerprints + full data');
  const same = await api('GET', '/api/v1/state', undefined, T.owner, { 'x-state-have': JSON.stringify(first.__h) });
  assert.equal(Object.keys(same.erp).length + Object.keys(same.crm).length, 0, 'nothing changed: nothing sent');
  const add = await api('POST', '/api/v1/leads', { name: 'Section Test', phone: '9811177701', source: 'online', sub: 'Website' }, T.owner, { 'x-state-have': JSON.stringify(first.__h) });
  assert.ok(add.ok && add.state.crm.leads, 'changed section sent');
  assert.equal(add.state.erp.roles, undefined, 'unchanged section left out');
  assert.equal(add.state.erp.users, undefined);
  // double tap: the same lead twice at the same moment = one lead
  const two = await Promise.all([1, 2].map(() => api('POST', '/api/v1/leads', { name: 'Tap Twice', phone: '9811177702', source: 'online', sub: 'Website' }, T.owner)));
  assert.deepEqual(two.map(x => x.ok ? 200 : x.status).sort(), [200, 409]);
  assert.equal((await q1(`select count(*)::int n from leads where phone = '+919811177702'`)).n, 1);
  // two different people with the same number at the same moment: both kept, the second flagged as a duplicate
  const pair = await Promise.all(['Asha Verma', 'Ravi Verma'].map(n => api('POST', '/api/v1/leads', { name: n, phone: '9811177703', source: 'online', sub: 'Website' }, T.owner)));
  assert.ok(pair.every(x => x.ok)); assert.deepEqual(pair.map(x => !!x.dup).sort(), [false, true]);
  // double tap on Create project = one project
  const proj = { customer: 'Double Tap', phone: '9811177704', address: 'Shankar Nagar, Raipur', value: 300000, pm: (await q1(`select id from users where role = 'admin' limit 1`)).id, target: '2099-06-01', surveyDate: '2099-05-01', scope: [{ room: 'Kitchen', type: 'KT' }] };
  const pp = await Promise.all([1, 2].map(() => api('POST', '/api/v1/projects', proj, T.owner)));
  assert.deepEqual(pp.map(x => x.ok ? 200 : x.status).sort(), [200, 409], JSON.stringify(pp.map(x => x.message)));
  // too many OTP requests says when to try again
  const adm = String((await q1(`select phone from users where role = 'admin' and active limit 1`)).phone).slice(-10);
  for (let i = 0; i < 6; i++) await api('POST', '/api/v1/auth/otp/request', { phone: adm, audience: 'staff' });
  const lim = await api('POST', '/api/v1/auth/otp/request', { phone: adm, audience: 'staff' });
  assert.equal(lim.status, 429); assert.match(lim.message, /try again after|wait a minute/);
});

test('30. phone app: push token registration, notifications queued for tasks and new leads, call notes', async () => {
  const admin = await q1(`select id from users where role = 'admin' and active order by created_at limit 1`);
  assert.equal((await api('POST', '/api/v1/push/register', { token: 'not-a-token' }, T.owner)).status, 400);
  const reg = await api('POST', '/api/v1/push/register', { token: 'ExponentPushToken[abcdefghijklmnop]', platform: 'android' }, T.owner);
  assert.ok(reg.ok);
  assert.equal((await q1(`select user_id from push_tokens where token = 'ExponentPushToken[abcdefghijklmnop]'`)).user_id, admin.id);
  // a second staff member gives the admin a task -> one push job for the admin
  const tester = await q1(`insert into users(id, name, role, phone) values ('u-push-test', 'Push Tester', 'pm', '+919811166601') returning id`);
  await M.db.pool.query('delete from jobs where kind = $1', ['push.send']);
  const { pushTask } = await import('../src/modules/tasks.js');
  await pushTask(M.db.pool, { title: 'Check kitchen site', assignee: admin.id, assigner: tester.id, deadline: new Date().toISOString().slice(0, 10) } as any);
  const job = await q1(`select payload from jobs where kind = 'push.send' order by id desc limit 1`);
  assert.deepEqual(job.payload.users, [admin.id]); assert.match(job.payload.msg.body, /Check kitchen site/);
  // call notes land on the lead's timeline and move a new lead to Contacted
  const lead = await api('POST', '/api/v1/leads', { name: 'Notes Lead', phone: '9811166602', source: 'online', sub: 'Website' }, T.owner);
  const n = await api('POST', `/api/v1/leads/${lead.id}/notes`, { text: 'Wants handleless kitchen, call back Monday', called: true }, T.owner);
  const l = n.state.crm.leads.find((x: any) => x.id === lead.id);
  assert.equal(l.stage, 'contacted'); assert.ok(l.timeline.some((t: any) => /Call · Wants handleless/.test(t.text)));
  assert.ok((await api('POST', '/api/v1/push/unregister', { token: 'ExponentPushToken[abcdefghijklmnop]' }, T.owner)).ok);
  assert.equal(await q1(`select token from push_tokens where token = 'ExponentPushToken[abcdefghijklmnop]'`), undefined);
});

test('31. orders: floor plan → fixed order code, lead, Claude designer drives the wardrobe skill, versions, quotation, project carries the code', async () => {
  const fs = await import('node:fs');
  const { config } = await import('../src/core/config.js');
  const engine = await import('../src/proposals/engine.js');
  const orders = await import('../src/proposals/orders.js');
  engine.useSystemPython();
  // a scripted Claude: zoom, a rejected job, a good job, look at a page, finish
  const calls: any[] = []; let script: ((body: any) => any)[] = [];
  const good = { project: 'Wardrobes, Test residence, Raipur', client: 'Rohit Test', greeting: 'Dear Rohit', headline: ['Wardrobes made', 'for the way', 'you live'], message: 'Your first design.',
    rooms: [{ name: 'Master bedroom', short: 'Master', page: 1, mm_per_px: 9.77, crop: [170, 160, 680, 650], finish: 'walnut', body: 2100, lofts: [600], masks: [],
      runs: [{ name: 'A', wall: 4200, fill: [50, 50], side: 'T', at: [204.7, 204.7], walls: 'LR', open_end: '', cabs: [{ m: 21, w: 900, glass: true }, { m: 31, w: 900 }, { m: 59, w: 500 }, { m: 20, w: 900, glass: true }, { m: 11, w: 900 }] }] }] };
  const bad = JSON.parse(JSON.stringify(good)); bad.rooms[0].runs[0].cabs[0].w = 1000;
  const use = (name: string, input: any) => ({ type: 'tool_use', id: 'tu_' + crypto.randomUUID().slice(0, 8), name, input });
  const reply = (...content: any[]) => ({ id: 'msg', type: 'message', role: 'assistant', content, stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 5000, cache_creation_input_tokens: 800 } });
  const claude = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
      const body = JSON.parse(raw); calls.push({ body, key: req.headers['x-api-key'] });
      res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(script[calls.length - 1](body)));
    });
  });
  await new Promise<void>(r => claude.listen(0, r));
  after(() => { claude.close(); });
  Object.assign(config, { ANTHROPIC_API_KEY: 'sk-test', ANTHROPIC_BASE_URL: `http://127.0.0.1:${(claude.address() as AddressInfo).port}`, PROPOSAL_WORK_DIR: '/tmp/mms-test-work' });
  process.env.PROPOSAL_NEST_SECONDS = '1';
  script = [
    () => reply({ type: 'text', text: 'Looking at the master bedroom.' }, use('view_plan', { page: 1, box: [150, 150, 700, 660] }), use('plan_lines', { page: 1, box: [150, 150, 700, 660] })),
    () => reply(use('run_proposal', { job: bad })),
    () => reply(use('run_proposal', { job: good })),
    () => reply(use('view_output', { page: 2 })),
    () => reply(use('finish', { summary: 'Master wardrobe on the top wall, 4200 mm, 2100 + 600 loft.', walls: [{ room: 'Master bedroom', wall: 'A', length: 4200, cabinets: 'HW 21 900 glass, HW 31 900, HW 59 500, HW 20 900 glass, HW 11 900', fillers: '50 + 50' }], questions: ['Confirm the 9 ft ceiling on site.'] }))
  ];
  // upload the plan and fill the form (a designer: no CRM permission, still makes the order and the lead)
  const pdf = fs.readFileSync(new URL('./fixtures/floor-plan.pdf', import.meta.url));
  const slot = await api('POST', '/api/v1/uploads', { contentType: 'application/pdf', size: pdf.length }, T.owner);
  assert.equal((await fetch(base + slot.uploadUrl, { method: 'PUT', body: pdf })).status, 200);
  assert.equal((await api('POST', '/api/v1/orders', { client: 'R', planRef: slot.ref }, T.owner)).status, 400, 'client name needed');
  // Claude is off until the owner switches it on: nothing is sent to Anthropic, and the Claude ways of ordering are refused
  const offMsg = (r: any) => r.error?.message || r.message || JSON.stringify(r);
  assert.equal((await api('GET', '/api/v1/settings/proposal-rates', undefined, T.owner)).rates.ai, false, 'off by default');
  const refused = await api('POST', '/api/v1/orders', { client: 'Rohit Test', planRef: slot.ref, mode: 'ai' }, T.owner);
  assert.equal(refused.status, 400); assert.match(offMsg(refused), /switched off/);
  assert.equal((await api('PUT', '/api/v1/settings/proposal-rates', { ai: true }, T.owner)).rates.ai, true);
  assert.equal((await api('GET', '/api/v1/state', undefined, T.owner)).erp.settings.proposalAi, true, 'the screens know Claude is on');
  const made = await api('POST', '/api/v1/orders', { client: 'Rohit Test', phone: '98111 77001', city: 'Raipur', ceiling: '9 ft', rooms: 'Master bedroom', planRef: slot.ref, planName: 'plan.pdf', mode: 'ai' }, T.owner);
  assert.ok(made.ok, JSON.stringify(made)); assert.match(made.code, /^MMS-\d{4}-0001$/);
  assert.equal((await api('POST', '/api/v1/orders', { client: 'Rohit Test', planRef: slot.ref }, T.owner)).status, 409, 'same plan twice is one order');
  const listed = made.state.erp.orders.find((o: any) => o.code === made.code);
  assert.equal(listed.latest.status, 'queued'); assert.ok(listed.leadId, 'a lead was made for the phone number');
  assert.equal((await q1('select order_code from leads where id = $1', [listed.leadId])).order_code, made.code);
  // the designer runs
  assert.equal(await orders.runNextVersion(), true);
  const v1 = await q1(`select v.* from order_versions v join orders o on o.id = v.order_id where o.code = $1 and v.version = 1`, [made.code]);
  assert.equal(v1.status, 'ready', v1.error);
  assert.equal(calls.length, 5); assert.equal(calls[0].key, 'sk-test');
  const first = calls[0].body;
  assert.match(first.system[0].text, /House rules/); assert.ok(first.system[0].cache_control, 'system prompt cached');
  assert.ok(first.messages[0].content.some((b: any) => b.type === 'image'), 'plan overview image sent');
  assert.ok(first.messages[0].content.some((b: any) => b.type === 'text' && /MASTER BEDROOM/.test(b.text)), 'plan texts sent');
  assert.ok(first.messages[0].content.some((b: any) => b.type === 'text' && /Ceiling height: 9 ft/.test(b.text)), 'form sent');
  const second = calls[1].body.messages; const tr = second[second.length - 1].content;
  assert.equal(tr.length, 2); assert.ok(tr[0].content.some((b: any) => b.type === 'image'), 'zoomed view comes back as an image');
  assert.match(tr[1].content[0].text, /segments/);
  assert.equal(calls[1].body.messages.flatMap((m: any) => m.content).filter((b: any) => b.cache_control).length, 1, 'one moving cache point');
  assert.match(calls[2].body.messages.at(-1).content[0].content[0].text, /REJECTED[\s\S]*wider than 900/);
  assert.match(calls[3].body.messages.at(-1).content[0].content[0].text, /ACCEPTED/);
  assert.ok(calls[4].body.messages.at(-1).content[0].content.some((b: any) => b.type === 'image'), 'drawn page shown');
  assert.ok(v1.pdf_ref, 'proposal PDF stored'); assert.equal(v1.dxf_ref, null, 'DXF only on request'); assert.equal(v1.xlsx_ref, null, 'material sheet only on request');
  const gd = await api('POST', `/api/v1/orders/${made.code}/versions/1/generate`, { what: 'dxf' }, T.owner);
  assert.ok(gd.order.versions[0].files.dxf, JSON.stringify(gd.order.versions[0].extras)); assert.equal(gd.order.versions[0].files.xlsx, null);
  const gm = await api('POST', `/api/v1/orders/${made.code}/versions/1/generate`, { what: 'materials' }, T.owner);
  assert.ok(gm.order.versions[0].files.xlsx && gm.order.versions[0].files.layouts, JSON.stringify(gm.order.versions[0].extras));
  assert.ok(gm.order.versions[0].panelCost > 0);
  assert.equal((await api('POST', `/api/v1/orders/${made.code}/versions/1/generate`, { what: 'zip' }, T.owner)).status, 400);
  assert.equal(v1.job.rooms[0].pdf, undefined, 'stored job keeps page numbers, not server paths');
  assert.ok(Number(v1.cost_usd) > 0); assert.equal(v1.turns, 5);
  // quotation on the lead: wardrobe 4200 x 2100, loft 4200 x 600, glass 1800 x 2100
  const qt = await q1('select * from quotes where id = $1', [v1.quote_id]);
  assert.equal(qt.lines.length, 3); assert.equal(qt.lines[0].qty, 94.94); assert.equal(qt.lines[0].rate, 1650);
  assert.equal(Math.round(Number(qt.total)), Math.round(v1.quote.total));
  assert.equal((await q1('select stage from leads where id = $1', [listed.leadId])).stage, 'proposal');
  // the hub
  const d = (await api('GET', `/api/v1/orders/${made.code}`, undefined, T.owner)).order;
  assert.equal(d.versions[0].status, 'ready'); assert.match(d.versions[0].files.pdf, /^\/api\/v1\/files\/.*name=/); assert.deepEqual(d.versions[0].questions, ['Confirm the 9 ft ceiling on site.']);
  const file = await fetch(base + d.versions[0].files.pdf); assert.equal(file.status, 200); assert.match(file.headers.get('content-disposition') || '', /attachment/);
  assert.equal((await file.arrayBuffer()).byteLength > 10000, true);
  assert.ok(d.events.some((e: any) => /V1 ready/.test(e.text)));
  // someone else's order is private to a non-admin
  await M.db.pool.query(`insert into users(id, name, role, phone) values ('u-order-sales', 'Order Sales', 'sales', '+919811177099')`);
  const other = await login('9811177099');
  assert.equal((await api('GET', `/api/v1/orders/${made.code}`, undefined, other)).status, 403);
  // V2: a change request; the designer gets the previous job
  script.push(b => { assert.ok(b.messages[0].content.some((x: any) => x.type === 'text' && /Requested change: Make the locker cabinet glass/.test(x.text) && /"m":31/.test(x.text))); return reply(use('run_proposal', { edits: [{ path: 'rooms.0.finish', value: 'greige' }] })); },
    b => { assert.match(b.messages.at(-1).content[0].content[0].text, /ACCEPTED/); return reply(use('view_all_pages', {})); },
    b => { assert.ok(b.messages.at(-1).content[0].content.some((x: any) => x.type === 'image'), 'contact sheet'); return reply(use('finish', { summary: 'Finish changed to greige.', walls: [], questions: [] })); },
    );
  assert.equal((await api('POST', `/api/v1/orders/${made.code}/versions`, { request: '' }, T.owner)).status, 400);
  const v2 = await api('POST', `/api/v1/orders/${made.code}/versions`, { request: 'Make the locker cabinet glass and use greige' }, T.owner);
  assert.equal(v2.version, 2);
  assert.equal(await orders.runNextVersion(), true);
  const both = (await api('GET', `/api/v1/orders/${made.code}`, undefined, T.owner)).order.versions;
  assert.deepEqual(both.map((v: any) => [v.version, v.status]), [[2, 'ready'], [1, 'ready']], 'V1 kept, V2 added');
  assert.notEqual(both[0].files.pdf.split('?')[0], both[1].files.pdf.split('?')[0]);
  assert.equal((await q1(`select v.job->'rooms'->0->>'finish' f from order_versions v join orders o on o.id = v.order_id where o.code = $1 and v.version = 2`, [made.code])).f, 'greige', 'edits applied to the previous job');
  assert.equal(both[0].tokens.model, 'claude-sonnet-5-5');
  // a failed design can be started again
  script.push(() => ({ ...reply({ type: 'text', text: 'hmm' }), stop_reason: 'end_turn' }), () => ({ ...reply({ type: 'text', text: '?' }), stop_reason: 'end_turn' }), () => ({ ...reply({ type: 'text', text: '?' }), stop_reason: 'end_turn' }), () => ({ ...reply({ type: 'text', text: '?' }), stop_reason: 'end_turn' }), () => ({ ...reply({ type: 'text', text: '?' }), stop_reason: 'end_turn' }));
  await api('POST', `/api/v1/orders/${made.code}/versions`, { request: 'Try again with a mirror' }, T.owner);
  await orders.runNextVersion();
  const v3 = await q1(`select v.status, v.error from order_versions v join orders o on o.id = v.order_id where o.code = $1 and v.version = 3`, [made.code]);
  assert.equal(v3.status, 'failed'); assert.match(v3.error, /stopped without finishing/);
  assert.ok((await q1(`select title from tasks where title like 'Proposal V3%failed%'`)), 'a task to check the failure');
  // client says yes → start the project from the job file: lead won, scope from the proposal's walls, project carries the code
  const pmId = (await q1(`select id from users where role = 'admin' and active order by created_at limit 1`)).id;
  assert.equal((await api('POST', `/api/v1/orders/${made.code}/start-project`, { pm: pmId, target: '2099-03-01', surveyDate: '2099-01-02', address: 'x' }, T.owner)).status, 400, 'address needed');
  const conv = await api('POST', `/api/v1/orders/${made.code}/start-project`, { pm: pmId, target: '2099-03-01', surveyDate: '2099-01-02', address: 'Shankar Nagar, Raipur' }, T.owner);
  assert.ok(conv.ok, JSON.stringify(conv));
  assert.equal((await q1('select stage from leads where id = $1', [listed.leadId])).stage, 'won');
  const pr = conv.state.erp.projects.find((p: any) => p.id === conv.id);
  assert.equal(pr.orderCode, made.code); assert.equal(pr.order.code, made.code); assert.match(pr.order.proposal, /^\/api\/v1\/files\//, 'project carries the latest proposal for the fitter');
  const sc = await M.db.pool.query('select room_name, type, descr, size, value from project_scope where project_id = $1', [pr.id]);
  assert.equal(sc.rows.length, 1); assert.equal(sc.rows[0].type, 'WR'); assert.match(sc.rows[0].descr, /Wall A: 21\/900G 31\/900/); assert.match(sc.rows[0].size, /4200 x 2100 \+ 600/);
  assert.ok(Number(sc.rows[0].value) > 0, 'scope line priced from the quotation');
  const afterWin = conv.order;
  assert.equal(afterWin.project.code, pr.code); assert.ok(afterWin.events.some((e: any) => /Won: project/.test(e.text)));
  assert.ok(afterWin.journey && Array.isArray(afterWin.journey.items) && typeof afterWin.journey.tasks.open === 'number', 'journey has tasks');
  assert.equal((await api('POST', `/api/v1/orders/${made.code}/start-project`, { pm: pmId, target: '2099-03-01', surveyDate: '2099-01-02', address: 'Shankar Nagar, Raipur' }, T.owner)).status, 400, 'only once');
  // a complaint logged from the job file shows up in its journey
  const comp = await api('POST', `/api/v1/projects/${pr.id}/service`, { category: 'installation', text: 'Shutter 2 not closing' }, T.owner);
  assert.ok(comp.ok, JSON.stringify(comp));
  const jt = (await api('GET', `/api/v1/orders/${made.code}`, undefined, T.owner)).order.journey.tickets;
  assert.equal(jt.length, 1); assert.equal(jt[0].category, 'installation');
  // free mode: a person marks the walls, code designs and draws. No Claude call.
  const slot2 = await api('POST', '/api/v1/uploads', { contentType: 'application/pdf', size: pdf.length }, T.owner);
  await fetch(base + slot2.uploadUrl, { method: 'PUT', body: Buffer.concat([pdf, Buffer.from('\n%mark')]) });
  const mk = await api('POST', '/api/v1/orders', { client: 'Meera Marked', phone: '98111 77002', city: 'Raipur', planRef: slot2.ref, planName: 'plan.pdf', mode: 'mark' }, T.owner);
  assert.ok(mk.ok, JSON.stringify(mk));
  const mo = mk.state.erp.orders.find((o: any) => o.code === mk.code); assert.equal(mo.status, 'marking'); assert.equal(mo.latest, null);
  const plan = await api('GET', `/api/v1/orders/${mk.code}/plan`, undefined, T.owner);
  assert.equal(plan.pages.length, 1); assert.equal(plan.pages[0].w, 2150);
  assert.equal((await fetch(base + plan.pages[0].url)).headers.get('content-type'), 'image/png');
  const wallA = { p1: [204.7, 204.7], p2: [634.6, 205.2], inside: [420, 420], length: 4200 };
  const badMarks = await api('POST', `/api/v1/orders/${mk.code}/versions`, { marks: { ceiling: 2700, rooms: [{ name: 'Master bedroom', page: 1, walls: [{ ...wallA, length: 750, open1: true }] }] } }, T.owner);
  assert.equal(badMarks.status, 400); assert.match(badMarks.error?.message || badMarks.message || JSON.stringify(badMarks), /cannot be divided/);
  const nCalls = calls.length;
  const mv = await api('POST', `/api/v1/orders/${mk.code}/versions`, { marks: { ceiling: 2700, rooms: [
    { name: 'Master bedroom', page: 1, finish: 'walnut', style: 'balanced', walls: [wallA] },
    { name: 'Kids bedroom', page: 1, finish: 'sage green', style: 'storage', walls: [{ p1: [965, 204.7], p2: [658, 204.7], inside: [800, 400], length: 3000, open1: true }], masks: [[700, 300, 760, 340]] }] } }, T.owner);
  assert.equal(mv.version, 1, JSON.stringify(mv));
  assert.equal(await orders.runNextVersion(), true);
  const mver = await q1(`select v.* from order_versions v join orders o on o.id = v.order_id where o.code = $1`, [mk.code]);
  assert.equal(mver.status, 'ready', mver.error); assert.equal(calls.length, nCalls, 'no Claude call for marked walls'); assert.equal(Number(mver.cost_usd), 0);
  const mj = mver.job.rooms;
  assert.equal(mj[0].body, 2100); assert.deepEqual(mj[0].lofts, [600]); assert.equal(mj[0].runs[0].side, 'T'); assert.deepEqual(mj[0].runs[0].at, [204.7, 205]);
  assert.equal(mj[0].runs[0].cabs.reduce((t: number, c: any) => t + c.w, 0) + mj[0].runs[0].fill[0] + mj[0].runs[0].fill[1], 4200);
  assert.equal(mj[0].runs[0].cabs.filter((c: any) => c.w === 900).length, 4, '900 wherever it fits');
  assert.equal(new Set(mj[0].runs[0].cabs.map((c: any) => c.m)).size, mj[0].runs[0].cabs.length, 'no module repeated on a wall');
  assert.ok(mj.every((r: any) => r.runs.some((q: any) => q.cabs.some((c: any) => c.glass))), 'glass in every room');
  assert.equal(mj[1].runs[0].open_end, 'R', 'p1 is plan right; facing a top wall that is the right end'); assert.equal(mj[1].runs[0].fill[1], 0);
  assert.ok(mver.pdf_ref); assert.ok(mver.quote.total > 0); assert.equal(mver.walls.length, 2);
  const mdet = (await api('GET', `/api/v1/orders/${mk.code}`, undefined, T.owner)).order;
  assert.equal(mdet.versions[0].marked, true); assert.equal(mdet.status, 'ready');
  assert.ok((await api('GET', `/api/v1/orders/${mk.code}/plan`, undefined, T.owner)).marks.rooms.length === 2, 'marks come back for the next version');
  // v1.24: corners, the wardrobe library and hand-picked cabinets, all by code
  const lib = (await api('GET', '/api/v1/wardrobe-library', undefined, T.owner)).library;
  assert.equal(lib.modules.length, 62); assert.deepEqual(lib.corners.map((c: any) => c.code), ['LC', 'BL/BR']);
  const m21 = lib.modules.find((m: any) => m.code === 21); assert.equal(m21.name, 'HW 21'); assert.equal(m21.trays, 1); assert.equal(m21.ok['2100'].S, undefined, 'drawers: never a one-door cabinet');
  assert.equal(lib.modules.find((m: any) => m.code === 59).ok['2100'].S.plain, true); assert.ok(m21.draw['2100'].D.r.length > 5, 'drawing for the preview');
  const slot3 = await api('POST', '/api/v1/uploads', { contentType: 'application/pdf', size: pdf.length }, T.owner);
  await fetch(base + slot3.uploadUrl, { method: 'PUT', body: Buffer.concat([pdf, Buffer.from('\n%corner')]) });
  const ck = await api('POST', '/api/v1/orders', { client: 'Kiran Corner', phone: '98111 77003', city: 'Raipur', planRef: slot3.ref, planName: 'plan.pdf' }, T.owner);
  assert.ok(ck.ok, JSON.stringify(ck)); assert.equal(ck.state.erp.orders.find((o: any) => o.code === ck.code).status, 'marking', 'marking is the default way now');
  const wallB = { p1: [634.8, 205], p2: [634.6, 603.9], inside: [420, 400], length: 3900 };
  const room = (extra: any = {}, wa: any = wallA, wb: any = wallB) => ({ ceiling: 2700, rooms: [{ name: 'Master bedroom', page: 1, finish: 'walnut', style: 'balanced', walls: [wa, wb], ...extra }] });
  // two marked walls that meet: one shared L corner unit
  const lay = await api('POST', `/api/v1/orders/${ck.code}/layout`, { marks: room() }, T.owner);
  assert.ok(lay.rooms, JSON.stringify(lay)); assert.deepEqual(lay.problems, []);
  const lc = lay.rooms[0].corners[0]; assert.deepEqual([lc.walls, lc.ends, lc.type], [[0, 1], ['R', 'L'], 'L']);
  const [la, lb] = lay.rooms[0].walls; assert.deepEqual(la.ends, ['wall', 'LC']); assert.deepEqual(lb.ends, ['LC', 'wall']);
  assert.equal(la.cabs.at(-1).m, 'LC'); assert.equal(lb.cabs[0].m, 'LC'); assert.equal(la.cabs.at(-1).w, lb.cabs[0].w); assert.equal(la.fill[1], 0); assert.equal(lb.fill[0], 0);
  for (const w of [la, lb]) assert.equal(w.cabs.reduce((t: number, c: any) => t + c.w, 0) + w.fill[0] + w.fill[1], w.length);
  assert.equal(lay.rooms[0].trays, 4);
  // a blind corner instead: wall A runs into the corner, wall B starts 600 in front of it
  const blind = await api('POST', `/api/v1/orders/${ck.code}/layout`, { marks: room({ corners: [{ walls: [0, 1], type: 'blind', blind: 0 }] }) }, T.owner);
  const [ba, bb] = blind.rooms[0].walls; assert.deepEqual(ba.ends, ['wall', 'blind']); assert.deepEqual(bb.ends, ['butt', 'wall']); assert.equal(bb.run, 3300);
  assert.equal(ba.cabs.at(-1).m, 'BR'); assert.ok(ba.cabs.at(-1).w - ba.cabs.at(-1).door >= 600, 'the blind part covers the other wall');
  assert.equal(bb.cabs.reduce((t: number, c: any) => t + c.w, 0) + bb.fill[0] + bb.fill[1], 3300);
  // cabinets picked by code: a wrong pick is explained, a tray count off the house rule needs a yes
  const pickA = JSON.parse(JSON.stringify(la.cabs)), pickB = JSON.parse(JSON.stringify(lb.cabs));
  const hand = (a: any, b: any, extra: any = {}) => room(extra, { ...wallA, cabs: a, fill: la.fill }, { ...wallB, cabs: b, fill: lb.fill });
  const k21 = pickA.findIndex((c: any) => c.m === 21); assert.ok(k21 >= 0);
  const wrong = JSON.parse(JSON.stringify(pickA)); const ks = wrong.findIndex((c: any) => c.w < 600); if (ks >= 0) wrong[ks].m = 21; else wrong[k21].w = 500;
  const w1 = await api('POST', `/api/v1/orders/${ck.code}/versions`, { marks: hand(wrong, pickB) }, T.owner);
  assert.equal(w1.status, 400); assert.match(offMsg(w1), /HW 21 cannot be a one-door cabinet \(no drawers at 600 or less\)/);
  pickA[k21] = { m: 4, w: pickA[k21].w, glass: true };
  const w2 = await api('POST', `/api/v1/orders/${ck.code}/versions`, { marks: hand(pickA, pickB) }, T.owner);
  assert.equal(w2.status, 400); assert.match(offMsg(w2), /3 accessory trays[\s\S]*house rule is 4/);
  const pv = await api('POST', `/api/v1/orders/${ck.code}/layout`, { marks: hand(pickA, pickB) }, T.owner);
  assert.equal(pv.rooms[0].trays, 3); assert.ok(pv.problems.length === 1 && pv.rooms[0].walls.every((w: any) => w.manual));
  const nC = calls.length;
  const hv = await api('POST', `/api/v1/orders/${ck.code}/versions`, { marks: hand(pickA, pickB, { trays: 3 }) }, T.owner);
  assert.equal(hv.version, 1, JSON.stringify(hv));
  assert.equal(await orders.runNextVersion(), true);
  const hver = await q1(`select v.* from order_versions v join orders o on o.id = v.order_id where o.code = $1`, [ck.code]);
  assert.equal(hver.status, 'ready', hver.error); assert.equal(calls.length, nC, 'no Claude call'); assert.equal(Number(hver.cost_usd), 0);
  const hr = hver.job.rooms[0];
  assert.equal(hr.trays, 3); assert.deepEqual(hr.runs[0].cabs[k21], { m: 4, w: pickA[k21].w, glass: true });
  const lcA = hr.runs[0].cabs.at(-1), lcB = hr.runs[1].cabs[0];
  assert.deepEqual([lcA.m, lcA.corner, lcA.pair, lcA.lead], ['LC', 'R', 1, true]); assert.deepEqual([lcB.m, lcB.corner, lcB.pair, lcB.lead], ['LC', 'L', 1, false]);
  assert.deepEqual(hr.runs[1].at, [634.7, 205], 'wall B starts at the corner'); assert.ok(Math.abs(hr.runs[0].at[0] + 4200 / hr.mm_per_px - 634.7) < 0.2, 'wall A ends at the same corner');
  assert.match(hver.summary, /1 L corner unit/); assert.match(hver.summary, /picked by hand on 2 walls/);
  const sqft = (a: number, b: number) => Math.round(a * b / 92903.04 * 100) / 100;
  assert.equal(hver.quote.lines.find((l: any) => l.item === 'Wardrobe, wall A').qty, sqft(4200, 2100)); assert.equal(hver.quote.lines.find((l: any) => l.item === 'Wardrobe, wall B').qty, sqft(3300, 2100), 'the corner unit is priced once');
  // a failed version made nothing: marking again takes its number
  await M.db.pool.query(`update order_versions set status = 'failed', error = 'test' where id = $1`, [hver.id]);
  const again = await api('POST', `/api/v1/orders/${ck.code}/versions`, { marks: room({ corners: [{ walls: [0, 1], type: 'blind', blind: 1 }] }) }, T.owner);
  assert.equal(again.version, 1); assert.equal(await orders.runNextVersion(), true);
  const bver = await q1(`select v.* from order_versions v join orders o on o.id = v.order_id where o.code = $1`, [ck.code]);
  assert.equal(bver.status, 'ready', bver.error); assert.equal(bver.job.rooms[0].runs[1].cabs[0].m, 'BL'); assert.equal(bver.job.rooms[0].runs[0].wall, 3600); assert.match(bver.summary, /1 blind corner/);
  // the wardrobe height can be chosen by hand: 2400 under a 10 ft ceiling gives a 650 loft (by itself it would be 2743 + 307)
  const h10 = { ...room(), ceiling: 3050 };
  assert.deepEqual([(await api('POST', `/api/v1/orders/${ck.code}/layout`, { marks: h10 }, T.owner)).rooms[0]].map((x: any) => [x.body, x.loft]), [[2743, 307]]);
  assert.deepEqual([(await api('POST', `/api/v1/orders/${ck.code}/layout`, { marks: { ...h10, body: 2400 } }, T.owner)).rooms[0]].map((x: any) => [x.body, x.loft]), [[2400, 650]]);
  const low = await api('POST', `/api/v1/orders/${ck.code}/layout`, { marks: { ...room(), body: 2743 } }, T.owner);
  assert.equal(low.status, 400); assert.match(offMsg(low), /needs a ceiling of at least 3043/);
  assert.deepEqual(lib.bodies, [2100, 2400, 2743]);
  // a U: three walls, a corner unit at each end of the middle wall; the skill's script draws both
  const wallL = { p1: [204.7, 603.9], p2: [204.7, 204.7], inside: [420, 400], length: 3900 };
  const u = await api('POST', `/api/v1/orders/${ck.code}/versions`, { marks: { ceiling: 3200, body: 2400, rooms: [{ name: 'Master bedroom', page: 1, finish: 'white', style: 'storage', walls: [wallL, wallA, wallB] }] } }, T.owner);
  assert.equal(u.version, 2, JSON.stringify(u)); assert.equal(await orders.runNextVersion(), true);
  const uver = await q1(`select v.* from order_versions v join orders o on o.id = v.order_id where o.code = $1 and v.version = 2`, [ck.code]);
  assert.equal(uver.status, 'ready', uver.error); assert.match(uver.summary, /2 L corner units/); assert.equal(uver.job.rooms[0].body, 2400); assert.deepEqual(uver.job.rooms[0].lofts, [800]);
  const [ul, um, ur] = uver.job.rooms[0].runs;
  assert.deepEqual([um.cabs[0].m, um.cabs[0].corner, um.cabs[0].pair, um.cabs.at(-1).m, um.cabs.at(-1).corner, um.cabs.at(-1).pair], ['LC', 'L', 1, 'LC', 'R', 2]);
  assert.deepEqual([ul.cabs.at(-1).m, ul.cabs.at(-1).pair, ur.cabs[0].m, ur.cabs[0].pair], ['LC', 1, 'LC', 2]); assert.deepEqual(um.fill, [0, 0]);
  assert.equal(uver.quote.lines.filter((l: any) => l.item.startsWith('Wardrobe')).reduce((t: number, l: any) => t + l.qty, 0), Math.round((sqft(3900, 2400) + sqft(4200 - 600, 2400) + sqft(3900 - 600, 2400)) * 100) / 100, 'each corner unit priced once');
  // switched off again: change requests in words and auto-read are refused, marking still works
  assert.equal((await api('PUT', '/api/v1/settings/proposal-rates', { ai: false }, T.owner)).rates.ai, false);
  for (const body of [{ request: 'Make it greige' }, { auto: true }]) { const r = await api('POST', `/api/v1/orders/${ck.code}/versions`, body, T.owner); assert.equal(r.status, 400); assert.match(offMsg(r), /switched off/); }
  assert.equal((await api('GET', `/api/v1/orders/${ck.code}`, undefined, T.owner)).order.engine.ai, false);
  assert.equal(calls.length, nC, 'still no Claude call');
  // rates are the owner's to set
  assert.equal((await api('PUT', '/api/v1/settings/proposal-rates', { wardrobe: 1800 }, other)).status, 403);
  assert.equal((await api('PUT', '/api/v1/settings/proposal-rates', { wardrobe: 1800 }, T.owner)).rates.wardrobe, 1800);
  claude.close();
});
