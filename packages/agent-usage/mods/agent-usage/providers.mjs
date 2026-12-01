// Extra limit readers for Antigravity and Cursor.
// Claude/Codex stay in collect.mjs. These never throw into the caller: missing
// data returns null. Cursor hits the network with a stored access token (see RECIPE).

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

function appSupport(home) {
  const base = home || os.homedir();
  if (process.platform === 'darwin') return path.join(base, 'Library', 'Application Support');
  if (process.platform === 'win32') {
    if (base === os.homedir()) return process.env.APPDATA || path.join(base, 'AppData', 'Roaming');
    return path.join(base, 'AppData', 'Roaming');
  }
  if (base === os.homedir() && process.env.XDG_CONFIG_HOME) return process.env.XDG_CONFIG_HOME;
  return path.join(base, '.config');
}

function vscdbPath(home, app) {
  return path.join(appSupport(home), app, 'User', 'globalStorage', 'state.vscdb');
}

function vscdbCandidates(home, app) {
  const primary = vscdbPath(home, app);
  return [primary, `${primary}.backup`].filter((p) => {
    try { return fs.statSync(p).isFile(); } catch { return false; }
  });
}

let sqliteMod;
async function openDb(file) {
  if (sqliteMod === undefined) {
    // node:sqlite emits ExperimentalWarning on first import; keep collect stderr clean for tests.
    const prev = process.emitWarning;
    process.emitWarning = (w, type, ...rest) => {
      const msg = typeof w === 'string' ? w : w?.message;
      if ((type === 'ExperimentalWarning' || w?.name === 'ExperimentalWarning') && /SQLite/i.test(String(msg))) return;
      return Reflect.apply(prev, process, rest.length ? [w, type, ...rest] : type !== undefined ? [w, type] : [w]);
    };
    try { sqliteMod = await import('node:sqlite'); } catch { sqliteMod = null; }
    finally { process.emitWarning = prev; }
  }
  if (!sqliteMod || !file) return null;
  try { return new sqliteMod.DatabaseSync(file, { readOnly: true }); } catch { return null; }
}

function getItem(db, key) {
  try {
    const row = db.prepare('select value from ItemTable where key = ?').get(key);
    return row?.value ?? null;
  } catch { return null; }
}

// ---- protobuf (Antigravity userStatus) ------------------------------------

function varint(b, i) {
  let r = 0, s = 1;
  for (;;) {
    if (i >= b.length) throw new Error('eof');
    const x = b[i++];
    r += (x & 0x7f) * s;
    if (!(x & 0x80)) return [r, i];
    s *= 128;
  }
}

function pbFields(b) {
  const out = [];
  let i = 0;
  while (i < b.length) {
    let tag, v;
    [tag, i] = varint(b, i);
    const f = Math.floor(tag / 8), w = tag & 7;
    if (w === 0) { [v, i] = varint(b, i); out.push([f, v]); }
    else if (w === 1) { out.push([f, b.subarray(i, i + 8)]); i += 8; }
    else if (w === 5) { out.push([f, b.readFloatLE(i)]); i += 4; }
    else if (w === 2) { let l; [l, i] = varint(b, i); out.push([f, b.subarray(i, i + l)]); i += l; }
    else throw new Error('wire');
  }
  return out;
}
const pbGet = (b, f) => (b ? pbFields(b).find(([k]) => k === f)?.[1] : undefined);
const pbAll = (b, f) => (b ? pbFields(b).filter(([k]) => k === f).map(([, v]) => v) : []);

function parseAntigravityStatus(raw, at) {
  const outer = Buffer.from(String(raw).trim(), 'base64');
  const status = Buffer.from(pbGet(pbGet(pbGet(outer, 1), 2), 1).toString('utf8'), 'base64');
  const tier = pbGet(status, 36);
  const plan = tier ? String(pbGet(tier, 2) ?? pbGet(tier, 1) ?? '') || null : null;
  const groups = new Map();
  for (const model of pbAll(pbGet(status, 33) ?? Buffer.alloc(0), 1)) {
    const label = String(pbGet(model, 1) ?? '');
    const quota = pbGet(model, 15);
    if (!label || !quota) continue;
    const fraction = pbGet(quota, 1);
    if (typeof fraction !== 'number') continue;
    const reset = pbGet(quota, 2);
    const resetsAt = reset ? (pbGet(reset, 1) ?? 0) * 1000 || null : null;
    const group = /^gemini/i.test(label) ? 'gemini' : 'other';
    const g = groups.get(group);
    if (!g || fraction < g.fraction) groups.set(group, { fraction, resetsAt });
  }
  return statusToLimits(groups, plan, at);
}

function parseStatuslineQuota(doc, at) {
  const quota = doc?.quota;
  if (!quota || typeof quota !== 'object') return null;
  const groups = new Map();
  const take = (keys, group) => {
    for (const k of keys) {
      const b = quota[k];
      if (!b || typeof b !== 'object') continue;
      const fraction = typeof b.remaining_fraction === 'number' ? b.remaining_fraction : null;
      if (fraction === null) continue;
      let resetsAt = null;
      if (typeof b.reset_time === 'string') {
        const t = Date.parse(b.reset_time);
        if (Number.isFinite(t)) resetsAt = t;
      } else if (typeof b.reset_in_seconds === 'number') {
        resetsAt = at + b.reset_in_seconds * 1000;
      }
      const g = groups.get(group);
      if (!g || fraction < g.fraction) groups.set(group, { fraction, resetsAt });
    }
  };
  take(['gemini-weekly'], 'gemini');
  take(['gemini-5h'], 'gemini5h');
  take(['3p-weekly'], 'other');
  take(['3p-5h'], 'other5h');
  if (!groups.size) return null;
  return statusToLimits(groups, doc.plan ?? null, at);
}

function statusToLimits(groups, plan, at) {
  const gemini = groups.get('gemini');
  const other = groups.get('other');
  const gemini5h = groups.get('gemini5h');
  const other5h = groups.get('other5h');
  const weekSrc = gemini || other;
  if (!weekSrc) return null;
  const week = {
    pct: clampPct((1 - weekSrc.fraction) * 100),
    resets: weekSrc.resetsAt,
    samples: [],
    trail: [],
    restarts: [],
  };
  const fiveSrc = gemini5h || other5h;
  const fiveHour = fiveSrc ? {
    pct: clampPct((1 - fiveSrc.fraction) * 100),
    resets: fiveSrc.resetsAt,
  } : null;
  return { at, plan, week, fiveHour, weeks: [], source: gemini ? 'gemini' : 'other' };
}

function clampPct(n) {
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, n));
}

/** Antigravity limits from IDE state.vscdb and/or a statusline JSON cache. */
export async function antigravityLimits(home, now = Date.now()) {
  for (const app of ['Antigravity IDE', 'Antigravity', 'antigravity']) {
    for (const file of vscdbCandidates(home, app)) {
      const db = await openDb(file);
      if (!db) continue;
      try {
        const raw = getItem(db, 'antigravityUnifiedStateSync.userStatus');
        if (!raw) continue;
        const at = Math.round(fs.statSync(file).mtimeMs);
        const lim = parseAntigravityStatus(raw, at);
        if (lim?.week?.pct != null) return { ...lim, via: 'vscdb' };
      } catch {
        // format drift: try next source
      } finally { db.close(); }
    }
  }
  const caches = [
    path.join(home, '.local', 'state', 'herdr-usage', 'antigravity-statusline.json'),
    path.join(home, '.cache', 'herdr-agent-usage', 'antigravity-statusline.json'),
  ];
  for (const p of caches) {
    try {
      const st = fs.statSync(p);
      const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
      const lim = parseStatuslineQuota(doc, Math.round(st.mtimeMs));
      if (lim?.week?.pct != null) return { ...lim, via: 'statusline' };
    } catch {}
  }
  return null;
}

// ---- Cursor ----------------------------------------------------------------

function cursorTokenFromDb(db) {
  const v = getItem(db, 'cursorAuth/accessToken');
  return v ? String(v) : null;
}

function cursorPlanFromDb(db) {
  const v = getItem(db, 'cursorAuth/stripeMembershipType');
  return v ? String(v) : null;
}

function cursorTokenFromKeychain() {
  if (process.platform !== 'darwin') return null;
  try {
    const r = spawnSync('security', ['find-generic-password', '-s', 'cursor-access-token', '-w'], {
      encoding: 'utf8', timeout: 5000,
    });
    if (r.status !== 0) return null;
    const t = (r.stdout || '').trim();
    return t || null;
  } catch { return null; }
}

function jwtExpired(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return payload.exp && payload.exp * 1000 < Date.now();
  } catch { return false; }
}

function cycleMs(value) {
  if (value == null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value : value * 1000;
  }
  if (typeof value === 'string') {
    const n = Number(value);
    if (Number.isFinite(n)) return n > 1e12 ? n : n * 1000;
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

function boundedPercent(v) {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

function includedUsedPercent(plan) {
  const direct = boundedPercent(plan.totalPercentUsed);
  if (direct != null) return direct;
  const used = Number(plan.used ?? plan.totalSpend);
  const limit = Number(plan.limit);
  if (Number.isFinite(used) && Number.isFinite(limit) && limit > 0) {
    return Math.max(0, Math.min(100, (used / limit) * 100));
  }
  return null;
}

function parseDashboardUsage(j, at, planName) {
  const plan = j?.planUsage;
  if (!plan || typeof plan !== 'object') return null;
  const included = includedUsedPercent(plan);
  if (included == null) return null;
  const resets = cycleMs(j.billingCycleEnd);
  const week = {
    pct: included,
    resets,
    samples: [],
    trail: [],
    restarts: [],
  };
  const auto = boundedPercent(plan.autoPercentUsed);
  const fiveHour = auto != null ? { pct: auto, resets } : null;
  const api = boundedPercent(plan.apiPercentUsed);
  return {
    at,
    plan: planName,
    week,
    fiveHour,
    api: api != null ? { pct: api, resets } : null,
    weeks: [],
    via: 'dashboard',
  };
}

/** Cursor limits via DashboardService (preferred) or auth/usage. */
export async function cursorLimits(home, now = Date.now()) {
  let token = null;
  let planName = null;
  for (const file of vscdbCandidates(home, 'Cursor')) {
    const db = await openDb(file);
    if (!db) continue;
    try {
      token = cursorTokenFromDb(db) || token;
      planName = cursorPlanFromDb(db) || planName;
    } finally { db.close(); }
    if (token && !jwtExpired(token)) break;
  }
  // Keychain is machine-global: only when reading the real home (fixture --home stays closed).
  if ((!token || jwtExpired(token)) && (!home || path.resolve(home) === path.resolve(os.homedir()))) {
    const kc = cursorTokenFromKeychain();
    if (kc) token = kc;
  }
  if (!token) return null;
  if (jwtExpired(token)) return null;

  const at = now;
  try {
    const r = await fetch('https://api2.cursor.sh/aiserver.v1.DashboardService/GetCurrentPeriodUsage', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
      },
      body: '{}',
      signal: AbortSignal.timeout(12000),
    });
    if (r.ok) {
      const j = await r.json();
      const lim = parseDashboardUsage(j, at, planName);
      if (lim) return lim;
    }
  } catch {}

  // Fallback: monthly request counts from auth/usage (weaker fit for weekly pace).
  try {
    const r = await fetch('https://api2.cursor.sh/auth/usage', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const start = Date.parse(j.startOfMonth) || null;
    const resets = start ? new Date(start).setUTCMonth(new Date(start).getUTCMonth() + 1) : null;
    let requests = 0, max = 0;
    for (const [k, u] of Object.entries(j)) {
      if (!u || typeof u !== 'object') continue;
      requests += u.numRequests ?? 0;
      if (u.maxRequestUsage) max = Math.max(max, u.maxRequestUsage);
    }
    if (!max) return null;
    return {
      at,
      plan: planName,
      week: { pct: clampPct((requests / max) * 100), resets, samples: [], trail: [], restarts: [] },
      fiveHour: null,
      weeks: [],
      via: 'auth-usage',
      requests,
    };
  } catch {
    return null;
  }
}

/** Append a [ts, pct] sample into a weeks map keyed by reset time. */
export function recordWeekTrail(weeksMap, lim, now) {
  if (!lim?.week || lim.week.pct == null || lim.week.resets == null) return false;
  const key = String(lim.week.resets);
  const trail = Array.isArray(weeksMap[key]) ? weeksMap[key].slice() : [];
  const last = trail[trail.length - 1];
  const pct = lim.week.pct;
  if (!last || last[1] !== pct || now - last[0] > 60_000) {
    trail.push([now, pct]);
    weeksMap[key] = trail.slice(-480);
    lim.week.trail = weeksMap[key];
    return true;
  }
  lim.week.trail = trail;
  return false;
}

export { parseDashboardUsage, parseStatuslineQuota, parseAntigravityStatus };
