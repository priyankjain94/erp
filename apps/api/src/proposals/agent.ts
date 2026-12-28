import fs from 'node:fs';
import path from 'node:path';
import { config } from '../core/config.js';
import { log } from '../core/util.js';
import { py, SKILL_DIR } from './engine.js';

/* The designer: Claude reads the floor plan, writes the skill's job file, runs the skill's proposal script, looks at every
   drawn page and fixes what is wrong, then reports. All drawing is done by the skill's own Python scripts on this server;
   Claude only decides the design (walls, cabinets, coordinates) through the tools below. */

export interface PlanPage { page: number; w: number; h: number; texts: number; vector: boolean }
export interface DesignInput {
  dir: string;                 // work folder of this version
  pagesDir: string;            // prepared plan pages (page-N.png / .pdf / .json)
  pages: PlanPage[];
  outBase: string;             // e.g. <dir>/Sharma wardrobe proposal V2
  form: Record<string, any>;   // proposal form filled by the team
  company: string; logo: string;
  previous?: { job: any; summary: string; version: number } | null;
  change?: string;             // what to change (V2 onward)
  onStep?: (s: string) => void | Promise<void>;
  model?: string;              // Claude model for this run (admin setting), else PROPOSAL_MODEL
}
export interface DesignResult { job: any; summary: string; walls: any[]; questions: string[]; turns: number; tokens: Record<string, number>; costUsd: number; pages: number }

const PRICE: Record<string, [number, number]> = { opus: [5, 25], sonnet: [3, 15], haiku: [1, 5] };   // USD per million tokens, input / output (estimate)

function systemPrompt(inp: DesignInput) {
  const skill = fs.readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8').replace(/^---[\s\S]*?---\s*/, '');
  const modules = fs.readFileSync(path.join(SKILL_DIR, 'scripts/modules.py'), 'utf8');
  const example = JSON.stringify(JSON.parse(fs.readFileSync(path.join(SKILL_DIR, 'examples/agrawal.json'), 'utf8')));
  return `You are the wardrobe designer inside the ${inp.company} ERP. A team member uploaded a client's floor plan and filled a proposal form. You design the wardrobes by the skill below and produce the proposal through tools. Nobody can answer you while you work: never stop to ask. Use the form, the plan and the defaults, and put every open question in finish.

How this differs from the skill text (the skill was written for a shell; here you have tools):
- The plan is already prepared. Page N of the plan is a 130 dpi image; all pixel values (crop, at, masks, redraw, island px) are px on that image from the top left, exactly as the skill says. Use view_plan to zoom with a labelled grid and plan_lines (PDF plans only) to read exact wall line positions. The first message lists every text on the plan with its box.
- In each room write "page": N instead of "pdf"; the server fills the path. Do not write "logo" or "company"; the server sets them (${inp.company}).
- Step 5: call run_proposal with the whole job object the first time. To change it afterwards, send only edits: run_proposal with "edits": [{"path": "rooms.0.runs.1.cabs", "value": [...]}] (dot paths, numbers index lists); the server applies them to your last job. It answers REJECTED with reasons, or the page count and a line per wall. On REJECTED change the design, never the limits.
- Step 6: after it is accepted, call view_all_pages once: one small image of every page. Then open with view_output only the room plan pages (and any page that looks wrong): check old wardrobes fully masked, nothing of the room erased, shutters clear doors. Elevations are drawn by the script from the job, so do not open them one by one. Fix and run again when needed. Each run replaces the previous output of this version, so the last accepted run is what the client gets.
- Step 7: instead of a chat reply, call finish once, at the end, with the summary, the wall table and numbered questions. Mention sizes you scaled from the plan, door clashes, and heights above catalogue limits, and that site measurement is needed before cutting.
- Step 8 (materials) is run by the server after you finish. Do not try to run it.
- Keep the cover message short, warm and true, in the client's first name, for ${inp.company}. headline is 3 short lines.
- Work efficiently, every token is paid for: zoom only where you need precision, never view the same area twice without a reason, and keep any text between tool calls to one short line (no long reasoning, no restating the job).

=== SKILL: wardrobe-proposal ===
${skill}

=== scripts/modules.py (the catalogue) ===
${modules}

=== examples/agrawal.json (a finished job; its "pdf" paths are from another machine, you use "page") ===
${example}`;
}

const TOOLS = [
  { name: 'view_plan', description: 'See part of a plan page, zoomed, with a grid labelled in plan px (red = x, blue = y). Use it to find crop boxes, wall faces, door swings and old wardrobes to mask.',
    input_schema: { type: 'object', properties: { page: { type: 'integer' }, box: { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4, description: '[x0,y0,x1,y1] in plan px' }, grid: { type: 'number', description: 'grid step in px (optional)' } }, required: ['page', 'box'] } },
  { name: 'plan_lines', description: 'Exact straight vector line segments [x0,y0,x1,y1] in plan px inside a box, longest first. PDF plans only.',
    input_schema: { type: 'object', properties: { page: { type: 'integer' }, box: { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4 } }, required: ['page', 'box'] } },
  { name: 'run_proposal', description: 'Validate the job by the house rules and draw the proposal PDF and DXF. Returns REJECTED with reasons, or the result. Send the whole job once; later send only edits.',
    input_schema: { type: 'object', properties: { job: { type: 'object', description: 'the whole job file; rooms use "page" instead of "pdf"' },
      edits: { type: 'array', description: 'changes to your last job: [{path: "rooms.0.runs.1.cabs", value: ...}]; value null deletes the key', items: { type: 'object', properties: { path: { type: 'string' }, value: {} }, required: ['path'] } } } } },
  { name: 'view_all_pages', description: 'One small image with every page of the last accepted proposal, numbered. Use it once to spot problems.',
    input_schema: { type: 'object', properties: {} } },
  { name: 'view_output', description: 'See one page of the last accepted proposal PDF (page 1 = cover) at readable size.',
    input_schema: { type: 'object', properties: { page: { type: 'integer' } }, required: ['page'] } },
  { name: 'finish', description: 'Finish: the proposal is drawn and checked. Call once, last.',
    input_schema: { type: 'object', properties: {
      summary: { type: 'string', description: 'Short report for the team in plain words: what was designed, what was changed from the plan, what was assumed.' },
      walls: { type: 'array', items: { type: 'object', properties: { room: { type: 'string' }, wall: { type: 'string' }, length: { type: 'number' }, cabinets: { type: 'string', description: 'e.g. "HW 21 900 glass, HW 31 900, ..."' }, fillers: { type: 'string' } }, required: ['room', 'wall', 'length', 'cabinets'] } },
      questions: { type: 'array', items: { type: 'string' } } }, required: ['summary', 'walls', 'questions'] } }
];

type Block = Record<string, any>;
type Msg = { role: 'user' | 'assistant'; content: Block[] };

async function callClaude(model: string, system: Block[], messages: Msg[]) {
  const body = JSON.stringify({ model, max_tokens: 12000, system, tools: TOOLS, messages });
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(config.ANTHROPIC_BASE_URL.replace(/\/$/, '') + '/v1/messages', { method: 'POST', body,
        headers: { 'content-type': 'application/json', 'x-api-key': config.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(600000) });
    } catch (e: any) {
      if (attempt < 4) { await new Promise(r => setTimeout(r, 5000 * (attempt + 1))); continue; }
      throw new Error('Could not reach the Claude API: ' + (e?.message || e));
    }
    if (res.ok) return await res.json() as any;
    const txt = await res.text();
    if ([429, 500, 502, 503, 504, 529].includes(res.status) && attempt < 5) { await new Promise(r => setTimeout(r, Math.min(60000, 8000 * 2 ** attempt))); continue; }
    let msg = txt; try { msg = JSON.parse(txt).error?.message || txt; } catch { /* keep text */ }
    if (res.status === 401) throw new Error('The Claude API key is not valid. Check ANTHROPIC_API_KEY in the server settings.');
    throw new Error(`Claude API ${res.status}: ${msg.slice(0, 300)}`);
  }
}

const img = (file: string): Block => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: fs.readFileSync(file).toString('base64') } });
const txt = (text: string): Block => ({ type: 'text', text });

export async function designProposal(inp: DesignInput): Promise<DesignResult> {
  const modelId = inp.model || config.PROPOSAL_MODEL;
  const tmp = path.join(inp.dir, 'tmp'); fs.mkdirSync(tmp, { recursive: true });
  const step = async (s: string) => { try { await inp.onStep?.(s); } catch { /* status only */ } };
  const pageOk = (n: any) => inp.pages.find(p => p.page === Number(n));
  let accepted: { job: any; pages: number } | null = null; let finished: { summary: string; walls: any[]; questions: string[] } | null = null;
  let viewN = 0; let lastJob: any = inp.previous?.job ? JSON.parse(JSON.stringify(inp.previous.job)) : null;

  const resolveJob = (job: any) => {
    const j = JSON.parse(JSON.stringify(job || {}));
    if (!Array.isArray(j.rooms) || !j.rooms.length) throw new Error('job.rooms is empty');
    j.company = inp.company; j.logo = inp.logo;
    for (const r of j.rooms) {
      const n = r.page ?? 1; if (!pageOk(n)) throw new Error(`room "${r.name}": page ${n} does not exist`);
      r.pdf = path.join(inp.pagesDir, `page-${n}.pdf`);
    }
    return j;
  };
  const tools: Record<string, (a: any) => Promise<Block[] | string>> = {
    async view_plan(a) {
      const p = pageOk(a.page); if (!p) return `No page ${a.page}. Pages: ${inp.pages.map(x => x.page).join(', ')}`;
      const out = path.join(tmp, `view-${++viewN}.png`); const b = a.box || [0, 0, p.w, p.h];
      const r = await py('mms/tool.py', ['view', path.join(inp.pagesDir, `page-${p.page}.png`), ...b.map(String), out, '1200', String(a.grid || 0)], { cwd: inp.dir, tmp });
      if (r.code !== 0) return 'view failed: ' + r.err.slice(-300);
      return [txt(r.out.trim()), img(out)];
    },
    async plan_lines(a) {
      const p = pageOk(a.page); if (!p) return `No page ${a.page}`;
      if (!p.vector) return 'This page is an image (photo or scan): there are no vector lines. Read positions with view_plan.';
      const r = await py('mms/tool.py', ['lines', path.join(inp.pagesDir, `page-${p.page}.pdf`), ...(a.box || [0, 0, p.w, p.h]).map(String)], { cwd: inp.dir, tmp });
      return r.code === 0 ? r.out.trim().slice(0, 12000) : 'lines failed: ' + r.err.slice(-300);
    },
    async run_proposal(a) {
      let src = a.job;
      if (!src && Array.isArray(a.edits)) {
        if (!lastJob) return 'REJECTED\nThere is no earlier job to edit: send the whole job.';
        src = JSON.parse(JSON.stringify(lastJob));
        for (const e of a.edits) {
          const keys = String(e.path || '').split('.').filter(Boolean); if (!keys.length) return `REJECTED\nEmpty edit path.`;
          let o: any = src; for (const k of keys.slice(0, -1)) { if (o?.[k] === undefined) return `REJECTED\nEdit path ${e.path}: ${k} does not exist.`; o = o[k]; }
          const last = keys[keys.length - 1];
          if (e.value === null && !Array.isArray(o)) delete o[last]; else if (e.value === null) o.splice(Number(last), 1); else o[last] = e.value;
        }
      }
      if (!src) return 'REJECTED\nSend job (the whole job) or edits.';
      lastJob = JSON.parse(JSON.stringify(src));
      let job: any; try { job = resolveJob(src); } catch (e: any) { return 'REJECTED\n' + e.message; }
      await step('Drawing the proposal');
      const jf = path.join(inp.dir, 'job.json'); fs.writeFileSync(jf, JSON.stringify(job, null, 1));
      const tryBase = path.join(inp.dir, 'try', path.basename(inp.outBase)); fs.mkdirSync(path.dirname(tryBase), { recursive: true });
      for (const e of ['.pdf', '.dxf']) fs.rmSync(tryBase + e, { force: true });
      const r = await py('scripts/proposal.py', [jf, tryBase], { cwd: inp.dir, tmp, timeoutMs: 240000 });
      const out = (r.out + '\n' + r.err).trim();
      if (r.code !== 0 || !fs.existsSync(tryBase + '.pdf')) {
        const rej = out.indexOf('REJECTED'); return rej >= 0 ? out.slice(rej, rej + 4000) : 'The script failed:\n' + out.slice(-3000);
      }
      for (const e of ['.pdf', '.dxf']) fs.renameSync(tryBase + e, inp.outBase + e);
      fs.writeFileSync(path.join(inp.dir, 'job.accepted.json'), JSON.stringify(job, null, 1));
      fs.rmSync(path.join(inp.dir, 'out'), { recursive: true, force: true });
      const rr = await py('mms/tool.py', ['render', inp.outBase + '.pdf', path.join(inp.dir, 'out'), '62'], { cwd: inp.dir, tmp });
      const pages = rr.code === 0 ? JSON.parse(rr.out.trim()).pages : 0;
      accepted = { job: JSON.parse(JSON.stringify(src)), pages };
      await step('Checking the drawings');
      return `ACCEPTED. ${pages} pages (page 1 is the cover). Script output:\n${out.slice(-2500)}\nNow call view_all_pages, then open only the room plan pages with view_output.`;
    },
    async view_all_pages() {
      if (!accepted) return 'Nothing drawn yet: run_proposal first.';
      const out = path.join(tmp, `sheet-${++viewN}.png`);
      const r = await py('mms/tool.py', ['sheet', path.join(inp.dir, 'out'), out], { cwd: inp.dir, tmp });
      return r.code === 0 ? [txt(`All ${accepted.pages} pages, numbered in reading order.`), img(out)] : 'sheet failed: ' + r.err.slice(-300);
    },
    async view_output(a) {
      if (!accepted) return 'Nothing drawn yet: run_proposal first.';
      const f = path.join(inp.dir, 'out', `out-${Number(a.page)}.png`); if (!fs.existsSync(f)) return `No page ${a.page}; the proposal has ${accepted.pages} pages.`;
      return [txt(`Page ${a.page} of ${accepted.pages}`), img(f)];
    },
    async finish(a) {
      if (!accepted) return 'You cannot finish yet: no proposal has been accepted. Fix the job and run_proposal.';
      finished = { summary: String(a.summary || ''), walls: Array.isArray(a.walls) ? a.walls : [], questions: Array.isArray(a.questions) ? a.questions.map(String) : [] };
      return 'Done.';
    }
  };

  // first message: the form, the plan texts, an overview of every page
  const f = inp.form;
  const intro: Block[] = [txt(`Proposal form (filled by the team):
- Client: ${f.client || ''}${f.city ? ' · ' + f.city : ''}${f.address ? ' · ' + f.address : ''}
- Project line for the cover: ${f.project || `Wardrobes, ${f.client} residence${f.city ? ', ' + f.city : ''}`}
- Ceiling height: ${f.ceiling || 'not given (read the plan; otherwise use the skill default and say so)'}
- Rooms to design: ${f.rooms || 'every room with a wardrobe on the plan'}
- Finishes: ${f.finishes || 'skill defaults'}
- Notes from the team: ${f.notes || 'none'}
- Board rates (Rs per sq ft): 18 mm ${f.board18 || 200}, 8 mm ${f.board8 || 120}
Output name: "${path.basename(inp.outBase)}".`)];
  if (inp.previous) intro.push(txt(`This is version ${inp.previous.version + 1}. The previous version's job (V${inp.previous.version}) is below; start from it and change only what is asked.
Requested change: ${inp.change || '(none given: review and improve)'}
Previous summary: ${inp.previous.summary}
Previous job: ${JSON.stringify(inp.previous.job)}`));
  for (const p of inp.pages) {
    const texts = JSON.parse(fs.readFileSync(path.join(inp.pagesDir, `page-${p.page}.json`), 'utf8')) as any[];
    intro.push(txt(`Plan page ${p.page}: ${p.w} x ${p.h} px at 130 dpi, ${p.vector ? 'vector PDF' : 'image (photo/scan): pixel positions are image pixels'}.` +
      (texts.length ? ` Texts [text, x0, y0, x1, y1]:\n${JSON.stringify(texts.slice(0, 400))}` : '')));
    const out = path.join(tmp, `overview-${p.page}.png`);
    const r = await py('mms/tool.py', ['view', path.join(inp.pagesDir, `page-${p.page}.png`), '0', '0', String(p.w), String(p.h), out, '1400', '0'], { cwd: inp.dir, tmp });
    if (r.code === 0) intro.push(img(out));
  }
  intro.push(txt('Design the wardrobes now: work through the steps, run_proposal until accepted, check every page with view_output, then finish.'));

  const system: Block[] = [{ type: 'text', text: systemPrompt(inp), cache_control: { type: 'ephemeral' } }];
  const messages: Msg[] = [{ role: 'user', content: intro }];
  const tokens: Record<string, number> = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
  let turns = 0, nudges = 0;
  await step('Reading the floor plan');
  while (!finished) {
    if (++turns > config.PROPOSAL_MAX_TURNS) throw new Error(accepted ? 'The designer ran out of steps before checking the drawings.' : 'The designer could not get a design accepted in the allowed steps.');
    // one cache point at the end of the conversation: every turn re-reads the earlier turns from cache
    for (const m of messages) for (const b of m.content) delete b.cache_control;
    const last = messages[messages.length - 1].content; last[last.length - 1].cache_control = { type: 'ephemeral' };
    const res = await callClaude(modelId, system, messages);
    const u = res.usage || {}; tokens.input += u.input_tokens || 0; tokens.output += u.output_tokens || 0; tokens.cache_read += u.cache_read_input_tokens || 0; tokens.cache_write += u.cache_creation_input_tokens || 0;
    const content: Block[] = (res.content || []).filter((b: Block) => b.type !== 'thinking' || b.signature);
    messages.push({ role: 'assistant', content: content.length ? content : [txt('(no reply)')] });
    const uses = content.filter(b => b.type === 'tool_use');
    if (!uses.length) {
      if (res.stop_reason === 'max_tokens') { messages.push({ role: 'user', content: [txt('Continue.')] }); continue; }
      if (++nudges > 3) throw new Error('The designer stopped without finishing.');
      messages.push({ role: 'user', content: [txt(accepted ? 'Check the pages with view_output if you have not, then call finish.' : 'Nobody can answer questions here. Use defaults, write the job and call run_proposal.')] });
      continue;
    }
    const results: Block[] = [];
    for (const t of uses) {
      const fn = tools[t.name]; let out: Block[] | string;
      try { out = fn ? await fn(t.input || {}) : `Unknown tool ${t.name}`; } catch (e: any) { out = 'Tool error: ' + String(e?.message || e).slice(0, 500); }
      results.push({ type: 'tool_result', tool_use_id: t.id, content: typeof out === 'string' ? [txt(out)] : out });
    }
    messages.push({ role: 'user', content: results });
  }
  const model = modelId.includes('haiku') ? 'haiku' : modelId.includes('sonnet') ? 'sonnet' : 'opus';
  const [pi, po] = PRICE[model];
  const costUsd = (tokens.input * pi + tokens.cache_write * pi * 1.25 + tokens.cache_read * pi * 0.1 + tokens.output * po) / 1e6;
  log.info('proposal designed', inp.outBase, turns, 'turns', JSON.stringify(tokens), '$' + costUsd.toFixed(2));
  const a = accepted as unknown as { job: any; pages: number }, fz = finished as unknown as { summary: string; walls: any[]; questions: string[] };
  return { job: a.job, pages: a.pages, summary: fz.summary, walls: fz.walls, questions: fz.questions, turns, tokens, costUsd };
}
