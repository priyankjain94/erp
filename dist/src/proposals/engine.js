import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '../core/util.js';
/* The wardrobe proposal drawings are made by the skill's Python scripts.
   On start the server finds python3, installs the few libraries the scripts need into a local folder (once), and reports what it found on /api/health. */
export const PY_LIBS = ['reportlab', 'ezdxf', 'pymupdf', 'openpyxl', 'pillow'];
export const PY_DIR = path.resolve(process.env.PROPOSAL_PY_DIR || path.join(os.homedir(), '.mms-py'));
export const engine = { state: 'checking' };
let pyBin = '';
export function run(cmd, args, opts = {}) {
    return new Promise(resolve => {
        const p = execFile(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs || 120000, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, ...opts.env } }, (e, out, err) => {
            resolve({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out || ''), err: String(err || e?.message || '') });
        });
        if (opts.input !== undefined) {
            p.stdin?.write(opts.input);
            p.stdin?.end();
        }
    });
}
const has = async (bin) => (await run('sh', ['-c', `command -v ${bin}`], { timeoutMs: 5000 })).code === 0;
export const pythonEnv = () => ({ PYTHONPATH: PY_DIR, PYTHONNOUSERSITE: '1' });
export const python = () => pyBin;
export async function startEngine() {
    try {
        for (const b of [process.env.PROPOSAL_PYTHON || '', 'python3.12', 'python3.11', 'python3.13', 'python3.10', 'python3']) {
            if (!b)
                continue;
            const v = await run(b, ['-c', 'import sys;print("%d.%d.%d"%sys.version_info[:3])'], { timeoutMs: 8000 });
            const [ma, mi] = v.out.trim().split('.').map(Number);
            if (v.code === 0 && (ma > 3 || (ma === 3 && mi >= 9))) {
                pyBin = b;
                engine.python = v.out.trim();
                break;
            }
        }
        engine.pdftocairo = await has('pdftocairo');
        engine.gpp = await has('g++');
        if (!pyBin) {
            engine.state = 'missing';
            engine.note = 'python3 (3.9 or newer) not found on this server';
            return;
        }
        const check = () => run(pyBin, ['-c', 'import reportlab, ezdxf, pymupdf, openpyxl, PIL'], { env: pythonEnv(), timeoutMs: 60000 });
        if ((await check()).code === 0) {
            engine.state = 'ready';
            return;
        }
        engine.state = 'installing';
        fs.mkdirSync(PY_DIR, { recursive: true });
        let pip = await run(pyBin, ['-m', 'pip', '--version'], { timeoutMs: 20000 });
        if (pip.code !== 0) {
            // No pip: fetch the official bootstrap script and install pip into the same folder.
            const res = await fetch('https://bootstrap.pypa.io/get-pip.py');
            const gp = path.join(PY_DIR, 'get-pip.py');
            fs.writeFileSync(gp, Buffer.from(await res.arrayBuffer()));
            const r = await run(pyBin, [gp, '--target', path.join(PY_DIR, '_pip'), '--no-warn-script-location'], { timeoutMs: 300000 });
            if (r.code !== 0) {
                engine.state = 'missing';
                engine.note = 'pip install failed: ' + r.err.slice(-300);
                return;
            }
        }
        const env = { ...pythonEnv(), PYTHONPATH: PY_DIR + path.delimiter + path.join(PY_DIR, '_pip') };
        const inst = await run(pyBin, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--target', PY_DIR, '--upgrade', ...PY_LIBS], { env, timeoutMs: 900000 });
        if ((await check()).code === 0) {
            engine.state = 'ready';
            engine.note = undefined;
        }
        else {
            engine.state = 'missing';
            engine.note = 'library install failed: ' + (inst.err || inst.out).slice(-400);
        }
    }
    catch (e) {
        engine.state = 'missing';
        engine.note = String(e?.message || e).slice(0, 300);
    }
    log.info('proposal engine', JSON.stringify(engine));
}
