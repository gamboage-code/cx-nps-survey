const { run } = require('../lib/flush');

// Vercel cron, every minute (vercel.json). With CRON_SECRET set, Vercel sends it as a Bearer token and nobody else can trigger a run;
// without it anyone may, which is harmless: a run only moves already-queued rows to the sheet.
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== 'Bearer ' + secret) return res.status(401).json({ error: 'auth' });
  const drop = req.query && req.query.drop === '1' && process.env.VERCEL_ENV !== 'production';
  try { res.status(200).json(await run({ drop })); }
  catch (err) { console.error('[api/flush]', err); res.status(500).json({ error: err.message }); }
};
