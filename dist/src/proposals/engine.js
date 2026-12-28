import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { log } from '../core/util.js';
/* The wardrobe proposal drawings are made by the skill's Python scripts.
   On start the server finds python3, installs the few libraries the scripts need into a local folder (once), and reports what it found on /api/health. */
export const PY_LIBS = ['reportlab', 'ezdxf', 'pymupdf', 'openpyxl', 'pillow'];
const PY_BASE = path.resolve(process.env.PROPOSAL_PY_DIR || path.join(os.homedir(), '.mms-py'));
let PY_DIR = ''; // libraries for the Python found, one folder per Python version (wheels are version-specific)
export const PY_HOME = path.resolve(process.env.PROPOSAL_PY_HOME || path.join(os.homedir(), '.mms-python'));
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
export const pythonEnv = () => PY_DIR ? { PYTHONPATH: PY_DIR, PYTHONNOUSERSITE: '1' } : {};
export const python = () => pyBin;
/** Check the Claude API key with the free token-count call (no design is made). Reports ok / invalid / no key on /api/health. */
export async function checkClaudeKey(key, base, model) {
    if (!key) {
        engine.claude = 'no key';
        return;
    }
    try {
        const r = await fetch(base.replace(/\/$/, '') + '/v1/messages/count_tokens', { method: 'POST', signal: AbortSignal.timeout(20000),
            headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
            body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ok' }] }) });
        engine.claude = r.ok ? 'ok' : r.status === 401 ? 'key not valid' : r.status === 403 ? 'key not allowed (check billing/permissions)' : r.status === 404 ? 'model not available: ' + model : 'error ' + r.status;
    }
    catch (e) {
        engine.claude = 'unreachable';
    }
}
export async function startEngine() {
    try {
        engine.arch = os.arch();
        engine.glibc = (await run('sh', ['-c', 'ldd --version 2>&1 | head -1'], { timeoutMs: 5000 })).out.trim().split(' ').pop();
        engine.pdftocairo = await has('pdftocairo');
        engine.gpp = await has('g++');
        const findPy = async () => {
            for (const b of [process.env.PROPOSAL_PYTHON || '', path.join(PY_HOME, 'python/bin/python3'), 'python3.12', 'python3.11', 'python3.13', 'python3.10', 'python3']) {
                if (!b)
                    continue;
                const v = await run(b, ['-c', 'import sys;print("%d.%d.%d"%sys.version_info[:3])'], { timeoutMs: 8000 });
                const [ma, mi] = v.out.trim().split('.').map(Number);
                if (v.code === 0 && (ma > 3 || (ma === 3 && mi >= 9))) {
                    pyBin = b;
                    engine.python = v.out.trim();
                    PY_DIR = path.join(PY_BASE, `py${ma}.${mi}`);
                    return true;
                }
            }
            return false;
        };
        if (!await findPy()) {
            // No usable Python on the server: download a portable CPython build (python-build-standalone) into the home folder, once.
            engine.state = 'installing';
            engine.note = 'downloading Python';
            const arch = os.arch() === 'arm64' ? 'aarch64' : 'x86_64';
            let url = `https://github.com/astral-sh/python-build-standalone/releases/download/20241016/cpython-3.12.7+20241016-${arch}-unknown-linux-gnu-install_only.tar.gz`;
            try {
                const rel = await (await fetch('https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest', { headers: { 'User-Agent': 'mms-erp' } })).json();
                const re = new RegExp(`^cpython-3\\.12\\.\\d+\\+\\d+-${arch}-unknown-linux-gnu-install_only\\.tar\\.gz$`);
                const asset = (rel.assets || []).find((a) => re.test(a.name));
                if (asset)
                    url = asset.browser_download_url;
            }
            catch { /* keep the known build */ }
            fs.mkdirSync(PY_HOME, { recursive: true });
            const tgz = path.join(PY_HOME, 'python.tar.gz');
            const dl = await fetch(url);
            if (!dl.ok) {
                engine.state = 'missing';
                engine.note = `Python download failed (${dl.status})`;
                return;
            }
            fs.writeFileSync(tgz, Buffer.from(await dl.arrayBuffer()));
            const x = await run('tar', ['-xzf', tgz, '-C', PY_HOME], { timeoutMs: 300000 });
            fs.rmSync(tgz, { force: true });
            if (x.code !== 0 || !await findPy()) {
                engine.state = 'missing';
                engine.note = 'portable Python did not start: ' + x.err.slice(-200);
                return;
            }
            engine.note = undefined;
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
/** Folder of the vendored wardrobe-proposal skill (scripts, assets, our helper tool). */
export const SKILL_DIR = [path.resolve(process.cwd(), 'skills/wardrobe-proposal'), path.resolve(process.cwd(), 'apps/api/skills/wardrobe-proposal'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../skills/wardrobe-proposal'), path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../skills/wardrobe-proposal')]
    .find(d => fs.existsSync(path.join(d, 'SKILL.md'))) || path.resolve('skills/wardrobe-proposal');
/** Run one of the skill's Python scripts. tmp = a private scratch folder so two designs never share files. */
export function py(script, args, opts) {
    fs.mkdirSync(opts.tmp, { recursive: true });
    return run(pyBin || 'python3', [path.join(SKILL_DIR, script), ...args], { cwd: opts.cwd, timeoutMs: opts.timeoutMs || 180000,
        env: { ...pythonEnv(), WD_TMP: opts.tmp, MPLBACKEND: 'Agg', ...opts.env } });
}
/** Tests and local runs: use the system python when nothing else was set up. */
export function useSystemPython(bin = 'python3') { pyBin = bin; PY_DIR = ''; engine.state = 'ready'; }
