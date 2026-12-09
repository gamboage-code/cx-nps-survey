const { classifyHandler, HttpError } = require('../lib/handlers');

// Saving to the sheet takes a few seconds; the customer must not wait for it. On Vercel waitUntil keeps the function alive after
// the response has been sent. Without the package (local development) the write simply runs on its own.
let waitUntil = (p) => { p.catch(() => {}); };
try { waitUntil = require('@vercel/functions').waitUntil; } catch { /* local */ }

module.exports = async (req, res) => {
  // The page calls this (GET) as soon as it opens: it wakes the function, loads the accounts base and opens the connection to Claude,
  // so the answer to the comment does not pay for any of that.
  if (req.method === 'GET') {
    waitUntil(Promise.all([require('../lib/accounts').warm(), fetch('https://api.anthropic.com/', { signal: AbortSignal.timeout(5000) }).catch(() => {})]));
    return res.status(204).end();
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    res.status(200).json(await classifyHandler(req.body, req.headers, waitUntil));
  } catch (err) {
    if (!(err instanceof HttpError)) console.error('[api/classify]', err);
    res.status(err instanceof HttpError ? err.status : 500).json({ error: err instanceof HttpError ? err.message : 'server' });
  }
};
