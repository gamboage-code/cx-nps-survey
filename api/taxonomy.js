// Topic and sub-aspect lists (the same ones the follow-up shows to customers). The preview uses them to translate what a customer marked
// in the old Tally forms into topic ids, so a real comment can be compared with what the classifier infers.
const taxonomy = require('../lib/taxonomy.json');

module.exports = (req, res) => {
  const out = {};
  for (const brand of ['fudo', 'deli']) {
    out[brand] = taxonomy[brand].motivos.map((m) => {
      const all = [m.promoter, m.detractor].flatMap((l) => (Array.isArray(l) ? l : Object.values(l || {}).flat()));
      return { id: m.id, label: m.label, options: all.map((o) => o.label.replace(/\*\*/g, '')) };
    });
  }
  res.setHeader('cache-control', 'public, max-age=3600');
  res.status(200).json(out);
};
