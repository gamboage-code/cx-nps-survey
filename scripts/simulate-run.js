// Runs the real classifier (lib/classify.js, the same code and prompt production uses) over the sample made by simulate-prepare.js.
// Needs ANTHROPIC_API_KEY (see lib/env.js for where to put it). Writes out-<group>.json, which simulate-score.js reads.
// Usage: OUT_DIR=<folder> node scripts/simulate-run.js
const fs = require('fs');
const path = require('path');
const { loadEnv } = require('../lib/env');
const files = loadEnv();
const { withClaude } = require('../lib/classify');
const { MODEL } = require('../lib/config');

if (!process.env.ANTHROPIC_API_KEY) { console.error('Falta ANTHROPIC_API_KEY. Archivos de entorno leídos:', files.length ? files.join(', ') : 'ninguno'); process.exit(1); }
const OUT = process.env.OUT_DIR;
const CONCURRENCY = Number(process.env.CONCURRENCY || 5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function one(t) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return (await withClaude({ brand: t.brand, score: t.score, comment: t.comment, country: t.country, account: t.account })).raw; }
    catch (err) { if (attempt === 3) return { topic_id: null, confidence: 0, option_ranking: [], error: err.message.slice(0, 120) }; await sleep(1500 * attempt); }
  }
}

(async () => {
  console.log('Modelo:', MODEL);
  let errors = 0;
  for (const g of ['saas-fudo', 'fp', 'td', 'da', 'saas-deli']) {
    const truth = JSON.parse(fs.readFileSync(path.join(OUT, 'truth-' + g + '.json'), 'utf8'));
    const results = new Array(truth.length);
    let next = 0;
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
      while (next < truth.length) { const i = next++; results[i] = { id: truth[i].id, result: await one(truth[i]) }; }
    }));
    errors += results.filter((r) => r.result.error).length;
    fs.writeFileSync(path.join(OUT, 'out-' + g + '.json'), JSON.stringify(results));
    console.log(g, truth.length, 'clasificados');
  }
  console.log(errors ? 'Con errores de API: ' + errors + ' (quedaron como "sin tema")' : 'Sin errores de API');
})();
