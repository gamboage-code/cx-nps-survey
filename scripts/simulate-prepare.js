// Prepares a small simulation with real 26Q3 comments.
// For each comment the classifier sees ONLY what the production endpoint would see (score, comment, country).
// What the customer declared in the Tally form (motivo, submotivo) is kept apart and used afterwards to score the result.
//
// Usage: DATA_JSON=<dashboard DATA as json> OUT_DIR=<folder> [PER_GROUP=20] node scripts/simulate-prepare.js
// The data and the output contain customer comments: keep them out of the project folder.
const fs = require('fs');
const path = require('path');
const { systemFor, buildPrompt } = require('../lib/classify');

const d = JSON.parse(fs.readFileSync(process.env.DATA_JSON, 'utf8'));
const OUT = process.env.OUT_DIR;
const PER = Number(process.env.PER_GROUP || 20);
fs.mkdirSync(OUT, { recursive: true });
const D = d.dict, C = d.col;

// Small seeded PRNG so the sample can be reproduced.
let seed = 26032;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const GROUPS = [
  { key: 'saas-fudo', brand: 'fudo', match: (p, c) => p === 'SaaS' && c === 'Fudo' },
  { key: 'fp', brand: 'fudo', match: (p) => p === 'FP' },
  { key: 'td', brand: 'fudo', match: (p) => p === 'TD' },
  { key: 'da', brand: 'fudo', match: (p) => p === 'DA' },
  { key: 'saas-deli', brand: 'deli', match: (p, c) => p === 'SaaS' && c === 'Deli' },
];
const cls = (s) => (s >= 9 ? 'promotor' : s >= 7 ? 'neutro' : 'detractor');

for (const g of GROUPS) {
  const pool = d.com
    .map(([i, , txt]) => ({ i, txt: String(txt).trim() }))
    .filter(({ i, txt }) => D.ola[C.ola[i]] === 'Q3-26' && g.match(D.prod[C.prod[i]], D.clu[C.clu[i]]) && txt.split(/\s+/).length >= 3);
  // stratify by promoter / neutral / detractor so every segment is represented
  const byClass = { promotor: [], neutro: [], detractor: [] };
  for (const r of shuffle(pool)) byClass[cls(C.ltr[r.i])].push(r);
  const pick = [];
  while (pick.length < Math.min(PER, pool.length)) {
    for (const k of ['detractor', 'promotor', 'neutro']) { const r = byClass[k].shift(); if (r && pick.length < PER) pick.push(r); }
    if (!byClass.detractor.length && !byClass.promotor.length && !byClass.neutro.length) break;
  }
  const items = [], truth = [];
  pick.forEach((r, n) => {
    const id = g.key + '-' + String(n + 1).padStart(2, '0');
    const score = C.ltr[r.i];
    const pais = D.pais[C.pais[r.i]];
    const country = ['AR', 'CL', 'CO', 'MX'].includes(pais) ? pais : '';
    // Products the account uses, as the sampling base states them. Delivery Apps is known for the Delivery Apps questionnaire (napps);
    // elsewhere it is unknown when the account has the delivery module and "no" when it does not.
    const account = g.brand === 'fudo'
      ? { fp: D.fp[C.fp[r.i]] === 'Con', td: D.td[C.td[r.i]] === 'Con', da: C.napps[r.i] >= 0 ? true : (D.mdel[C.mdel[r.i]] === 'Con' ? null : false) }
      : undefined;
    items.push({ id, user: buildPrompt({ brand: g.brand, score, comment: r.txt, country, account }) });
    truth.push({ id, brand: g.brand, group: g.key, prod: D.prod[C.prod[r.i]], score, segment: cls(score), country, account,
      mot: C.mot[r.i] >= 0 ? D.mot[C.mot[r.i]] : '', sub: C.sub[r.i] >= 0 ? D.sub[C.sub[r.i]] : '', comment: r.txt });
  });
  fs.writeFileSync(path.join(OUT, 'items-' + g.key + '.json'), JSON.stringify(items));
  fs.writeFileSync(path.join(OUT, 'truth-' + g.key + '.json'), JSON.stringify(truth));
  console.log(g.key, 'pool', pool.length, 'sample', items.length, JSON.stringify(truth.reduce((a, t) => ((a[t.segment] = (a[t.segment] || 0) + 1), a), {})));
}
fs.writeFileSync(path.join(OUT, 'system-fudo.txt'), systemFor('fudo'));
fs.writeFileSync(path.join(OUT, 'system-deli.txt'), systemFor('deli'));
