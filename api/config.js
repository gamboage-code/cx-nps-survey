const { configHandler, HttpError } = require('../lib/handlers');

module.exports = (req, res) => {
  try {
    res.status(200).json(configHandler(req.query || {}, req.headers));
  } catch (err) {
    res.status(err instanceof HttpError ? err.status : 500).json({ error: err instanceof HttpError ? err.message : 'server' });
  }
};
