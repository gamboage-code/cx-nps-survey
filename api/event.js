const { eventHandler, HttpError } = require('../lib/handlers');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  try {
    res.status(200).json(await eventHandler(req.body, req.headers));
  } catch (err) {
    if (!(err instanceof HttpError)) console.error('[api/event]', err);
    res.status(err instanceof HttpError ? err.status : 500).json({ error: err instanceof HttpError ? err.message : 'server' });
  }
};
