// Scores the simulation: what the classifier inferred from the comment vs what the customer declared in the Tally form.
// Usage: OUT_DIR=<folder used by simulate-prepare.js> node scripts/simulate-score.js
const fs = require('fs');
const path = require('path');
const taxonomy = require('../lib/taxonomy.json');
const { optionsFor, toneOf } = require('../lib/classify');
const { CONFIDENCE_MIN } = require('../lib/config');

const OUT = process.env.OUT_DIR;
const MIN = Number(process.env.CONFIDENCE_MIN || CONFIDENCE_MIN);

// Dashboard motivo (what the customer picked, normalised by CX) -> topic id(s) in lib/taxonomy.json that mean the same.
const MAP = {
  'saas-fudo': { 'Gestión del negocio': ['gestion'], 'Salón y comensales': ['salon'], Costo: ['costo'], 'Atención al cliente': ['atencion'], 'Rendimiento y seguridad': ['rendimiento'] },
  fp: { Comisiones: ['pagos_comisiones'], Depósitos: ['pagos_depositos'], 'Dispositivo/Cobros': ['pagos_dispositivo'], Ecosistema: ['pagos_integracion'], 'Atención al cliente': ['atencion'] },
  td: { Costo: ['td_costo'], 'Atención al cliente': ['atencion'], Ecosistema: ['td_integracion'], Configuración: ['td_tienda'], Logística: ['td_logistica'], Marketing: ['td_marketing'], 'Agente de ventas IA': ['td_agente'] },
  da: { 'Recepción de pedidos': ['da_pedidos'], 'Gestión de pedidos en curso': ['da_pedidos'], 'Tienda e integración': ['da_configuracion'], 'Montos, pagos y reportes': ['da_montos'], 'Atención al cliente': ['atencion'], Costo: ['da_costo'] },
  'saas-deli': { 'Gestión del negocio': ['gestao'], 'Salón y comensales': ['salao'], Costo: ['custo'], 'Atención al cliente': ['atendimento'], 'Rendimiento y seguridad': ['desempenho'], Delivery: ['delivery'] },
};

const rows = [];
const review = [];
for (const g of Object.keys(MAP)) {
  const truth = JSON.parse(fs.readFileSync(path.join(OUT, 'truth-' + g + '.json'), 'utf8'));
  let out;
  try { out = JSON.parse(fs.readFileSync(path.join(OUT, 'out-' + g + '.json'), 'utf8')); } catch (e) { console.log(g, 'NO OUTPUT:', e.message.slice(0, 60)); continue; }
  const byId = Object.fromEntries(out.map((o) => [o.id, o.result]));
  const motivos = taxonomy[truth[0].brand].motivos;
  for (const t of truth) {
    const r = byId[t.id] || {};
    const ids = [...new Set(Array.isArray(r.topics) ? r.topics : [])].filter((id) => motivos.some((x) => x.id === id)).slice(0, 3);
    const m = ids.length === 1 ? motivos.find((x) => x.id === ids[0]) : null;
    const conf = Number(r.confidence) || 0;
    const opts = m ? optionsFor(m, toneOf(t.score), t.country) : [];
    // Two ways to show a follow-up: one clear topic, or an ambiguity between 2-3 topics of the customer's products.
    const cand = ids.length >= 2 ? ids : [];
    const single = !!(m && conf >= MIN && opts.length > 0);
    const amb = !single && !m && cand.length >= 2 && conf >= MIN;
    const shown = single || amb;
    const want = MAP[g][t.mot] || null; // null = the customer picked "Otro motivo" or nothing: no ground truth
    const ok = shown && want ? (single ? want.includes(m.id) : cand.some((id) => want.includes(id))) : null;
    const rank = (Array.isArray(r.option_ranking) ? r.option_ranking : []).map((n) => opts[Number(n) - 1]).filter(Boolean);
    rows.push({ g, id: t.id, segment: t.segment, shown, amb, cand, judgeable: !!want, ok, topic: m && m.id, conf, mot: t.mot, sub: t.sub, nc: !!r.needs_contact, so: !!r.sales_opportunity,
      top: rank.slice(0, 3).map((o) => o.label.replace(/\*\*/g, '')), nOpts: opts.length });
    if (single && ok) review.push({ id: t.id, group: g, segment: t.segment, declared_sub: t.sub, top3: rank.slice(0, 3).map((o) => o.label.replace(/\*\*/g, '')), all: opts.map((o) => o.label.replace(/\*\*/g, '')), comment: t.comment.slice(0, 220) });
  }
}
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-');
const sum = (rs) => {
  const j = rs.filter((r) => r.judgeable), sh = rs.filter((r) => r.shown), shj = sh.filter((r) => r.judgeable);
  return { n: rs.length, 'mostrada': sh.length + ' (' + pct(sh.length, rs.length) + ')', 'con verdad': j.length, 'acierto motivo (de las mostradas con verdad)': shj.filter((r) => r.ok).length + '/' + shj.length + ' (' + pct(shj.filter((r) => r.ok).length, shj.length) + ')',
    'mostrada y errada': shj.filter((r) => !r.ok).length, 'cobertura correcta (de las con verdad)': shj.filter((r) => r.ok).length + '/' + j.length + ' (' + pct(shj.filter((r) => r.ok).length, j.length) + ')',
    'de ellas ambiguas (2-3 opciones de tema)': sh.filter((r) => r.amb).length + ' (acierto ' + shj.filter((r) => r.amb && r.ok).length + '/' + shj.filter((r) => r.amb).length + ')',
    'otro motivo mostrada': sh.filter((r) => !r.judgeable).length, 'necesita contacto': rows.length && rs.filter((r) => r.nc).length, 'oportunidad venta': rs.filter((r) => r.so).length };
};
console.log('Umbral de confianza:', MIN);
for (const g of Object.keys(MAP)) console.log('\n== ' + g, JSON.stringify(sum(rows.filter((r) => r.g === g))));
console.log('\n== TOTAL', JSON.stringify(sum(rows)));
for (const s of ['promotor', 'neutro', 'detractor']) console.log('   ' + s, JSON.stringify(sum(rows.filter((r) => r.segment === s))));
const bins = [[0, 0.5], [0.5, 0.7], [0.7, 0.85], [0.85, 1.01]];
console.log('\nCalibración (confianza -> acierto, solo con verdad):');
for (const [lo, hi] of bins) { const b = rows.filter((r) => r.judgeable && r.topic && r.conf >= lo && r.conf < hi); const okc = b.filter((r) => r.topic && MAP[r.g][r.mot] && MAP[r.g][r.mot].includes(r.topic)).length; console.log(' ', lo + '-' + hi, okc + '/' + b.length, pct(okc, b.length)); }
console.log('\nBarrido de umbral (mostrada / acierto de motivo entre las mostradas con verdad):');
for (const th of [0.5, 0.6, 0.7, 0.8]) {
  const sh = rows.filter((r) => r.topic && r.conf >= th && r.nOpts > 0), shj = sh.filter((r) => r.judgeable);
  const okc = shj.filter((r) => MAP[r.g][r.mot] && MAP[r.g][r.mot].includes(r.topic)).length;
  console.log('  >=' + th, 'mostrada', sh.length + '/' + rows.length, '(' + pct(sh.length, rows.length) + ')', '| acierto', okc + '/' + shj.length, pct(okc, shj.length));
}
fs.writeFileSync(path.join(OUT, 'rows.json'), JSON.stringify(rows));
fs.writeFileSync(path.join(OUT, 'review-submotivos.json'), JSON.stringify(review, null, 1));
fs.writeFileSync(path.join(OUT, 'amb.json'), JSON.stringify(rows.filter((r) => r.amb).map((r) => ({ id: r.id, declared: r.mot, candidates: r.cand, conf: r.conf, ok: r.ok })), null, 1));
fs.writeFileSync(path.join(OUT, 'wrong.json'), JSON.stringify(rows.filter((r) => r.shown && r.judgeable && !r.ok).map((r) => ({ id: r.id, predicted: r.topic, declared: r.mot, conf: r.conf })), null, 1));
console.log('\nSubmotivos a revisar:', review.length, '| archivos en', OUT);
