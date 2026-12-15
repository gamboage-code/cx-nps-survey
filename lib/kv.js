// Upstash Redis over its REST API (no dependency). The survey shares the CX360 database: every key it uses starts with nps:<env>:,
// so production, preview and local development never read or write each other's keys, nor CX360's.
// Env (added by the Vercel Upstash integration, prefix STORAGE): STORAGE_KV_REST_API_URL, STORAGE_KV_REST_API_TOKEN.
const url = () => process.env.STORAGE_KV_REST_API_URL || process.env.KV_REST_API_URL || '';
const token = () => process.env.STORAGE_KV_REST_API_TOKEN || process.env.KV_REST_API_TOKEN || '';
const enabled = () => !!(url() && token());
const key = (name) => `nps:${process.env.VERCEL_ENV || 'dev'}:${name}`;

// Runs several commands in one request; returns their results in order. Throws if the request or any command fails.
async function pipeline(commands, timeoutMs = 5000) {
  const res = await fetch(url().replace(/\/+$/, '') + '/pipeline', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token().trim(), 'content-type': 'application/json' },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error('Upstash ' + res.status + ' ' + (await res.text()).slice(0, 200));
  const out = await res.json();
  const bad = out.find((r) => r && r.error);
  if (bad) throw new Error('Upstash: ' + bad.error);
  return out.map((r) => r.result);
}
const cmd = async (...args) => (await pipeline([args]))[0];

module.exports = { enabled, key, pipeline, cmd };
