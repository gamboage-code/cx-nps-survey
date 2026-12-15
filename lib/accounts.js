// What we know about an account from the sampling base: country, plan, modules, and which Fudo products it uses (Fudo Pagos, Tu Delivery,
// apps de delivery). The classifier uses it as context (ambiguous comments, "asks for something the account does not have"), and the country
// decides country-specific option lists and the Engagement team a commercial task goes to.
//
// Source, in order:
//   1. Google Sheet tab "Cuentas" when the Sheets credentials are set. The first row has the column names, in any order (see COLUMNS below).
//      Cached 10 minutes. A failed read is retried (once right away if it failed fast, then again a minute later) and never replaces
//      a good copy; with no good copy yet, the next lookups wait for the retry instead of being served an empty base.
//   2. data/accounts.json (development), same field names.
// Product values: TRUE / sí / 1 = uses it, FALSE / no / 0 = does not, empty or anything else = unknown.
const fs = require('fs');
const path = require('path');
const sheets = require('./sheets');
const kv = require('./kv');

const TTL_MS = 10 * 60 * 1000;
const RETRY_MS = 60 * 1000;
let cache = null;

// Accepted header names (lower case, no accents) for each field.
const COLUMNS = {
  id: ['account_id', 'cuenta', 'id', 'id_cuenta', 'id de cuenta'],
  country: ['pais', 'country'],
  plan: ['plan'],
  modules: ['modulos', 'modules'],
  fp: ['usa_fp', 'fudo_pagos', 'fp'],
  td: ['usa_td', 'tu_delivery', 'td'],
  da: ['usa_apps', 'delivery_apps', 'apps', 'da'],
};
const norm = (s) => String(s === undefined || s === null ? '' : s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const flag = (v) => {
  const s = norm(v);
  if (['true', '1', 'si', 'yes', 'y', 'x'].includes(s)) return true;
  if (['false', '0', 'no', 'n'].includes(s)) return false;
  return null;
};

const COUNTRIES = {
  argentina: 'AR', chile: 'CL', mexico: 'MX', colombia: 'CO', brasil: 'BR', brazil: 'BR', uruguay: 'UY', peru: 'PE', paraguay: 'PY',
  ecuador: 'EC', bolivia: 'BO', venezuela: 'VE', 'costa rica': 'CR', panama: 'PA', guatemala: 'GT', 'republica dominicana': 'DO',
};
// "AR", "ar" or "Argentina" -> "AR"; anything else -> ''.
const countryCode = (v) => {
  const s = norm(v);
  if (/^[a-z]{2}$/.test(s)) return s.toUpperCase();
  return COUNTRIES[s] || '';
};

const text = (v) => String(v === undefined || v === null ? '' : v).trim().slice(0, 300);

function toAccount(get) {
  return { fp: flag(get('fp')), td: flag(get('td')), da: flag(get('da')), country: countryCode(get('country')), plan: text(get('plan')), modules: text(get('modules')) };
}

async function readSheet() {
  const range = (process.env.ACCOUNTS_TAB || 'Cuentas') + '!A1:Z';
  const started = Date.now();
  try { return await sheets.read(range); } catch (err) {
    // A quick failure (network blip, script busy) gets one more try now; a timeout already took 15 s, so it waits for the next retry.
    if (Date.now() - started > 5000) throw err;
    console.error('[accounts] sheet read failed, retrying:', err.message);
    return sheets.read(range);
  }
}

// Returns { map, ok }: ok is false when the sheet could not be read and the map is the local fallback.
async function load() {
  const map = new Map();
  if (sheets.enabled()) {
    try {
      const rows = await readSheet();
      const header = (rows[0] || []).map(norm);
      const col = {};
      for (const [field, names] of Object.entries(COLUMNS)) col[field] = header.findIndex((h) => names.includes(h));
      if (col.id < 0) throw new Error('the Cuentas tab has no account_id column');
      for (const row of rows.slice(1)) {
        const id = text(row[col.id]);
        if (id) map.set(id, toAccount((field) => (col[field] >= 0 ? row[col[field]] : '')));
      }
      return { map, ok: true };
    } catch (err) { console.error('[accounts] sheet read failed:', err.message); }
  }
  try {
    const list = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'accounts.json'), 'utf8'));
    for (const a of list) {
      map.set(String(a.account_id), toAccount((field) => ({ country: a.pais || a.country, plan: a.plan, modules: a.modulos || a.modules, fp: a.usa_fp, td: a.usa_td, da: a.usa_apps })[field]));
    }
  } catch { /* no local file: every account is unknown */ }
  return { map, ok: !sheets.enabled() };
}

// Reading the sheet takes a few seconds, so nobody waits for it twice: the first read is awaited (and normally done ahead of time by
// warm(), called while the customer is still choosing a score); after that an expired copy is served as it is while a fresh one loads.
let loading = null;
const refresh = () => {
  if (!loading) {
    loading = load().then(({ map, ok }) => {
      if (ok) cache = { at: Date.now(), map, ok };
      // Failed: keep a good copy if there is one, else use the fallback; either way try again in a minute, not in ten.
      else cache = { at: Date.now() - TTL_MS + RETRY_MS, map: cache && cache.ok ? cache.map : map, ok: !!(cache && cache.ok) };
    }).catch(() => {}).finally(() => { loading = null; });
  }
  return loading;
};

// With Upstash connected, the Cuentas tab is copied there every 10 minutes by the flush job (one read of the sheet for everybody),
// and each lookup is one fast HGET: thousands of surveys opening at once never queue on the sheet.
const KV_TTL_MS = 10 * 60 * 1000;
const hashKey = () => kv.key('accounts'), stampKey = () => kv.key('accounts:at');
async function syncToKv(force = false) {
  const at = Number(await kv.cmd('GET', stampKey())) || 0;
  if (!force && Date.now() - at < KV_TTL_MS) return { fresh: true };
  const { map, ok } = await load();
  if (!ok) throw new Error('Cuentas could not be read');
  const tmp = kv.key('accounts:new');
  const fields = [...map].flatMap(([id, a]) => [id, JSON.stringify(a)]);
  await kv.cmd('DEL', tmp);
  for (let i = 0; i < fields.length; i += 1000) await kv.pipeline([['HSET', tmp, ...fields.slice(i, i + 1000)]], 15000);
  await kv.pipeline(map.size ? [['RENAME', tmp, hashKey()], ['SET', stampKey(), String(Date.now())]] : [['DEL', hashKey()], ['SET', stampKey(), String(Date.now())]]);
  return { synced: map.size };
}
const local = new Map(); // per instance: id -> { at, value }
async function lookupKv(id) {
  const hit = local.get(id);
  if (hit && Date.now() - hit.at < 60000) return hit;
  const [raw, exists] = await kv.pipeline([['HGET', hashKey(), id], ['EXISTS', stampKey()]], 3000);
  if (!exists) return null; // never synced yet: use the sheet
  const entry = { at: Date.now(), value: raw ? JSON.parse(raw) : null };
  if (local.size > 5000) local.clear();
  local.set(id, entry);
  return entry;
}

// Returns {fp, td, da (each true, false or null = unknown), country, plan, modules}, or null when the account is not in the base.
async function lookup(accountId) {
  if (!accountId) return null;
  if (kv.enabled()) {
    try { const e = await lookupKv(String(accountId)); if (e) return e.value; }
    catch (err) { console.error('[accounts] Upstash lookup failed, using the sheet:', err.message); }
  }
  if (!cache) await refresh();
  else if (Date.now() - cache.at > TTL_MS) {
    // With a good copy, serve it while a fresh one loads; with only the fallback, wait for the retry (at most once a minute).
    if (cache.ok) refresh(); else await refresh();
  }
  return (cache && cache.map.get(String(accountId))) || null;
}

// With Upstash there is nothing to warm up (the copy is already there); without it, the first read of the sheet starts early.
const warm = () => (kv.enabled() ? Promise.resolve() : lookup('-'));

module.exports = { lookup, warm, countryCode, syncToKv };
