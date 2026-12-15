// Tells Userpilot that an account already answered this wave, so the flow can stop showing the survey to anyone of that account.
// Sets two company properties through the real-time HTTP API (POST /v1/companies/identify):
//   nps_respondida_ola   = the wave of the answer ("26Q4"); the flow's audience excludes companies where it equals the current wave
//   nps_respondida_fecha = when (ISO, UTC)
// Needs USERPILOT_API_KEY (Settings > Environment in Userpilot). USERPILOT_ENDPOINT defaults to the US data center; the EU one is
// https://analytex-eu.userpilot.io. Without a key it does nothing. It never throws: a failure only means the survey may show again.
const TIMEOUT_MS = 4000;

const waveOf = (iso) => {
  const d = new Date(iso || Date.now());
  return `${String(d.getUTCFullYear()).slice(2)}Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
};

async function markAnswered(accountId, timestamp) {
  const key = process.env.USERPILOT_API_KEY;
  const id = String(accountId || '').trim();
  if (!key) { console.log('[userpilot] no USERPILOT_API_KEY'); return false; }
  if (!/^\d+$/.test(id)) return false;
  const endpoint = (process.env.USERPILOT_ENDPOINT || 'https://analytex.userpilot.io').replace(/\/+$/, '');
  try {
    const res = await fetch(`${endpoint}/v1/companies/identify`, {
      method: 'POST',
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-Version': '2020-09-22' },
      body: JSON.stringify({ company_id: id, metadata: { nps_respondida_ola: waveOf(timestamp), nps_respondida_fecha: new Date(timestamp || Date.now()).toISOString() } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error('[userpilot] identify failed', res.status, (await res.text().catch(() => '')).slice(0, 200));
    else console.log('[userpilot] identify ok', res.status, id);
    return res.ok;
  } catch (e) {
    console.error('[userpilot] identify failed', e.name || e.message);
    return false;
  }
}

module.exports = { markAnswered, waveOf };
