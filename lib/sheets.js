// Minimal Google Sheets client (service account, no dependencies).
const crypto = require('crypto');

let cached = null;
async function accessToken() {
  if (cached && cached.exp > Date.now() + 60000) return cached.token;
  const sa = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const claim = b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(sa.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig }),
  });
  if (!res.ok) throw new Error('Google token ' + res.status + ' ' + (await res.text()).slice(0, 200));
  const j = await res.json();
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

const base = () => 'https://sheets.googleapis.com/v4/spreadsheets/' + process.env.SHEET_ID + '/values/';
const tab = () => process.env.SHEET_TAB || 'Eventos';

async function call(url, method, body) {
  const res = await fetch(url, { method, headers: { authorization: 'Bearer ' + (await accessToken()), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('Sheets ' + res.status + ' ' + (await res.text()).slice(0, 300));
  return res.json();
}

// Two ways to reach the sheet:
//   1. Apps Script web app (APPS_SCRIPT_URL + APPS_SCRIPT_SECRET): runs as the sheet owner, no Google Cloud needed. See apps-script/.
//   2. Service account (GOOGLE_SERVICE_ACCOUNT_JSON + SHEET_ID).
const viaScript = () => !!(process.env.APPS_SCRIPT_URL && process.env.APPS_SCRIPT_SECRET);
const enabled = () => viaScript() || !!(process.env.GOOGLE_SERVICE_ACCOUNT_JSON && process.env.SHEET_ID);

async function script(payload) {
  const res = await fetch(process.env.APPS_SCRIPT_URL, {
    method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(15000),
    headers: { 'content-type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: process.env.APPS_SCRIPT_SECRET.trim(), ...payload }),
  });
  let j;
  try { j = await res.json(); } catch { throw new Error('Apps Script answered ' + res.status + ' (not JSON: is the deployment open to "Anyone"?)'); }
  if (!j.ok) throw new Error('Apps Script: ' + j.error);
  return j;
}

// RAW (API) / text-prefixed (script): values are stored as text, so a comment starting with "=" can never run as a formula.
const appendRows = (rows, tabName = tab()) => viaScript()
  ? script({ action: 'append', tab: tabName, rows })
  : call(base() + encodeURIComponent(tabName + '!A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', 'POST', { values: rows });
const append = (row, tabName = tab()) => appendRows([row], tabName);
const writeHeader = (cols) => viaScript()
  ? script({ action: 'header', tab: tab(), cols })
  : call(base() + encodeURIComponent(tab() + '!A1') + '?valueInputOption=RAW', 'PUT', { values: [cols] });

async function read(range) {
  if (viaScript()) return (await script({ action: 'read', range })).values;
  const res = await fetch(base() + encodeURIComponent(range), { headers: { authorization: 'Bearer ' + (await accessToken()) } });
  if (!res.ok) throw new Error('Sheets ' + res.status + ' ' + (await res.text()).slice(0, 300));
  return (await res.json()).values || [];
}

module.exports = { append, appendRows, writeHeader, read, enabled, tab };
