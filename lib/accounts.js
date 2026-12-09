// What we know about an account from the sampling base: country, plan, modules, and which Fudo products it uses (Fudo Pagos, Tu Delivery,
// apps de delivery). The classifier uses it as context (ambiguous comments, "asks for something the account does not have"), and the country
// decides country-specific option lists and the Engagement team a commercial task goes to.
//
// Source, in order:
//   1. Google Sheet tab "Cuentas" when the Sheets credentials are set. The first row has the column names, in any order (see COLUMNS below).
//      Cached 10 minutes.
//   2. data/accounts.json (development), same field names.
// Product values: TRUE / sí / 1 = uses it, FALSE / no / 0 = does not, empty or anything else = unknown.
const fs = require('fs');
const path = require('path');
const sheets = require('./sheets');

const TTL_MS = 10 * 60 * 1000;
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

async function load() {
  const map = new Map();
  if (sheets.enabled()) {
    try {
      const rows = await sheets.read((process.env.ACCOUNTS_TAB || 'Cuentas') + '!A1:Z');
      const header = (rows[0] || []).map(norm);
      const col = {};
      for (const [field, names] of Object.entries(COLUMNS)) col[field] = header.findIndex((h) => names.includes(h));
      if (col.id < 0) throw new Error('the Cuentas tab has no account_id column');
      for (const row of rows.slice(1)) {
        const id = text(row[col.id]);
        if (id) map.set(id, toAccount((field) => (col[field] >= 0 ? row[col[field]] : '')));
      }
      return map;
    } catch (err) { console.error('[accounts] sheet read failed:', err.message); }
  }
  try {
    const list = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'accounts.json'), 'utf8'));
    for (const a of list) {
      map.set(String(a.account_id), toAccount((field) => ({ country: a.pais || a.country, plan: a.plan, modules: a.modulos || a.modules, fp: a.usa_fp, td: a.usa_td, da: a.usa_apps })[field]));
    }
  } catch { /* no local file: every account is unknown */ }
  return map;
}

// Reading the sheet takes a few seconds, so nobody waits for it twice: the first read is awaited (and normally done ahead of time by
// warm(), called while the customer is still choosing a score); after that an expired copy is served as it is while a fresh one loads.
let loading = null;
const refresh = () => {
  if (!loading) loading = load().then((map) => { cache = { at: Date.now(), map }; }).catch(() => {}).finally(() => { loading = null; });
  return loading;
};

// Returns {fp, td, da (each true, false or null = unknown), country, plan, modules}, or null when the account is not in the base.
async function lookup(accountId) {
  if (!accountId) return null;
  if (!cache) await refresh();
  else if (Date.now() - cache.at > TTL_MS) refresh();
  return (cache && cache.map.get(String(accountId))) || null;
}

const warm = () => lookup('-');

module.exports = { lookup, warm, countryCode };
