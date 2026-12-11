// Patch of lib/taxonomy.json: adds "ease of use" to the performance topic (rendimiento in Fudo, desempenho in Deli),
// for promoters and detractors. Real NPS comments praise or criticise it often ("fácil de usar", "intuitivo",
// "difícil de aprender") and no option fitted them. Approved by Tavo in December 2026.
// Usage: node scripts/add-facilidad-de-uso.js   (running it twice gives the same result)
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, '..', 'lib', 'taxonomy.json');
const slug = (s) => s.replace(/\*\*/g, '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

const ADD = {
  fudo: {
    topic: 'rendimiento',
    promoter: 'El sistema es **fácil de usar** y de aprender',
    detractor: 'Es **difícil de aprender** o poco intuitivo',
    kw: ['fácil de usar', 'facil de usar', 'intuitiv', 'sencill', 'amigable', 'difícil de aprender', 'dificil de aprender'],
  },
  deli: {
    topic: 'desempenho',
    promoter: 'O sistema é **fácil de usar** e de aprender',
    detractor: 'É **difícil de aprender** ou pouco intuitivo',
    kw: ['fácil de usar', 'facil de usar', 'intuitiv', 'simples de usar', 'difícil de aprender', 'dificil de aprender'],
  },
};

const tax = JSON.parse(fs.readFileSync(FILE, 'utf8'));
for (const [brand, a] of Object.entries(ADD)) {
  const topic = tax[brand].motivos.find((m) => m.id === a.topic);
  if (!topic) throw new Error(`${brand}: no topic ${a.topic}`);
  for (const tone of ['promoter', 'detractor']) {
    const opt = { id: slug(a[tone]), label: a[tone] };
    // A tone holds one list, or one list per group of countries: add the option to each.
    const lists = Array.isArray(topic[tone]) ? [topic[tone]] : Object.values(topic[tone] || {});
    for (const list of lists) if (!list.some((o) => o.id === opt.id)) list.push(opt);
  }
  const kw = (tax._keywords[brand][a.topic] = tax._keywords[brand][a.topic] || []);
  for (const k of a.kw) if (!kw.includes(k)) kw.push(k);
}
fs.writeFileSync(FILE, JSON.stringify(tax, null, 1) + '\n');
console.log('taxonomy.json: ease of use added to fudo/rendimiento and deli/desempenho');
