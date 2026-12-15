// Moves queued rows (see storage.js) to the sheet in batches, and keeps a copy of the Cuentas tab in Upstash (see accounts.js).
// Called every minute by the Vercel cron (api/flush.js). One run at a time: a lock in Upstash skips a run that overlaps the previous one.
const kv = require('./kv');
const sheets = require('./sheets');
const { queueKey, ACTIONS_TAB } = require('./storage');
const accounts = require('./accounts');

const BATCH = 200;          // rows per write to the sheet
const BUDGET_MS = 40000;    // stop starting new batches after this (the function may run 60 s)

async function drain(tabName, deadline, out) {
  const k = queueKey(tabName);
  while (Date.now() < deadline) {
    const items = await kv.cmd('LRANGE', k, 0, BATCH - 1);
    if (!items || !items.length) break;
    const rows = [];
    for (const s of items) { try { rows.push(JSON.parse(s)); } catch { console.error('[flush] dropped a row that is not JSON'); } }
    // Rows leave the queue only after the sheet accepted them: a failed write is retried in the next run.
    if (rows.length) await sheets.appendRows(rows, tabName);
    await kv.cmd('LTRIM', k, items.length, -1);
    out[tabName] = (out[tabName] || 0) + rows.length;
  }
}

async function run({ drop = false } = {}) {
  if (!kv.enabled()) return { ok: false, error: 'Upstash not connected' };
  const lock = kv.key('flush:lock'), id = String(Date.now()) + Math.random();
  if ((await kv.cmd('SET', lock, id, 'NX', 'EX', 55)) !== 'OK') return { ok: true, skipped: 'another run in progress' };
  const out = { written: {}, queued: {} };
  try {
    const tabs = [sheets.tab(), ACTIONS_TAB];
    if (!sheets.enabled()) {
      // Preview and local runs have no sheet: report (and on request drop) what is queued.
      for (const t of tabs) out.queued[t] = await kv.cmd('LLEN', queueKey(t));
      if (drop) await kv.pipeline(tabs.map((t) => ['DEL', queueKey(t)]));
      return { ok: true, sheet: false, dropped: drop, ...out };
    }
    const deadline = Date.now() + BUDGET_MS;
    for (const t of tabs) {
      try { await drain(t, deadline, out.written); } catch (err) { console.error('[flush]', t, err.message); out.error = err.message; }
    }
    try { out.accounts = await accounts.syncToKv(); } catch (err) { console.error('[flush] accounts', err.message); out.accountsError = err.message; }
    for (const t of tabs) out.queued[t] = await kv.cmd('LLEN', queueKey(t));
    return { ok: !out.error, ...out };
  } finally {
    // Release only our own lock.
    if ((await kv.cmd('GET', lock)) === id) await kv.cmd('DEL', lock);
  }
}

module.exports = { run };
