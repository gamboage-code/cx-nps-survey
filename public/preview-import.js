// Reads real NPS answers from local files for the preview agent. Nothing is uploaded: the files are read in the browser.
// Understands:
//   - Tally exports of the old NPS forms ("... NPS ... 26Q3 vSent_Submissions_<date>.csv"), one or several at once. The score, motivo,
//     submotivo and comment questions live in different columns per segment; the first filled one is used.
//   - The "truth" files of scripts/simulate-prepare.js (JSON).
//   - Any CSV/JSON with a comment column and a score column (comentario/comment, puntaje/score/nps).
// The declared motivo is translated into topic ids: first by the submotivo text (the taxonomy was built from the same Tally options),
// then by keywords in the motivo text.
(function (root) {
  'use strict';
  const norm = (s) => String(s ?? '').replace(/\*\*/g, '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

  function parseCsv(text) {
    text = text.replace(/^﻿/, '');
    const first = text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : text.length);
    const count = (ch) => first.split(ch).length - 1;
    const sep = count('\t') > count(',') && count('\t') > count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const head = rows.shift() || [];
    return { head, rows: rows.filter((r) => r.some((c) => c && c.trim())) };
  }

  // Which questionnaire a file is, from its name or its score question.
  function groupOf(name, scoreQuestion) {
    const s = norm(name + ' ' + scoreQuestion);
    if (/deli|probabilidade/.test(s)) return 'saas-deli'; // "Delivery" is not Deli
    if (/apps de delivery|delivery nps|\bda\b/.test(s)) return 'da';
    if (/fudo pagos|terminal|\bfp\b/.test(s)) return 'fp';
    if (/tienda online|tu delivery|\btd\b/.test(s)) return 'td';
    return 'saas-fudo';
  }

  // Motivo text -> topic ids, per questionnaire (fallback when the submotivo does not identify the topic).
  const KEYWORDS = {
    'saas-fudo': [[/atencion/, ['atencion']], [/salon|comensal/, ['salon']], [/costo|precio|caro/, ['costo']], [/gestion|administr/, ['gestion']], [/rendimiento|seguridad|lent|estab/, ['rendimiento']]],
    fp: [[/comision|tasa/, ['pagos_comisiones']], [/deposit|acredit/, ['pagos_depositos']], [/dispositivo|terminal|cobr/, ['pagos_dispositivo']], [/integracion|ecosistema|sistema fudo/, ['pagos_integracion']], [/atencion/, ['atencion']]],
    td: [[/costo|comision|precio/, ['td_costo']], [/atencion/, ['atencion']], [/integracion|ecosistema/, ['td_integracion']], [/configur|tienda/, ['td_tienda']], [/logistic|envio|repart|courier/, ['td_logistica']], [/marketing|promocion/, ['td_marketing']], [/agente/, ['td_agente']]],
    da: [[/recepcion|recibir|gestion de los pedidos|gestionar los pedidos|pedidos en curso/, ['da_pedidos']], [/tienda|integracion/, ['da_configuracion']], [/monto|pago|reporte/, ['da_montos']], [/atencion/, ['atencion']], [/costo|precio/, ['da_costo']]],
    'saas-deli': [[/atendimento/, ['atendimento']], [/salao|comanda/, ['salao']], [/custo|preco|caro/, ['custo']], [/gestao/, ['gestao']], [/desempenho|seguranca|lent/, ['desempenho']], [/delivery|cardapio|ifood|apps/, ['da_pedidos', 'da_configuracao', 'da_valores', 'td_loja', 'td_integracao']]],
  };
  // Dashboard labels (normalised by CX), for files exported from the NPS dashboard.
  const DASHBOARD = {
    'gestion del negocio': { fudo: ['gestion'], deli: ['gestao'] }, 'salon y comensales': { fudo: ['salon'], deli: ['salao'] }, 'atencion al cliente': { fudo: ['atencion'], deli: ['atendimento'] },
    'rendimiento y seguridad': { fudo: ['rendimiento'], deli: ['desempenho'] }, comisiones: { fudo: ['pagos_comisiones'] }, depositos: { fudo: ['pagos_depositos'] },
    'dispositivo cobros': { fudo: ['pagos_dispositivo'] }, 'recepcion de pedidos': { fudo: ['da_pedidos'] }, 'gestion de pedidos en curso': { fudo: ['da_pedidos'] },
    'tienda e integracion': { fudo: ['da_configuracion'] }, 'montos pagos y reportes': { fudo: ['da_montos'] }, logistica: { fudo: ['td_logistica'] }, marketing: { fudo: ['td_marketing'] },
    'agente de ventas ia': { fudo: ['td_agente'] }, configuracion: { fudo: ['td_tienda'] },
  };

  function topicsFor(brand, group, motivo, sub, taxonomy) {
    if (!motivo && !sub) return null;
    const list = (taxonomy && taxonomy[brand]) || [];
    const ns = norm(sub);
    if (ns && !/^(otro|outro)/.test(ns)) {
      const hits = list.filter((m) => m.options.some((o) => { const no = norm(o); return no === ns || (ns.length > 25 && (no.startsWith(ns.slice(0, 40)) || ns.startsWith(no.slice(0, 40)))); }));
      // An option text can exist under two topics (e.g. the same complaint in two products): keep the ones of this questionnaire when possible.
      if (hits.length) {
        const prefix = { fp: 'pagos_', td: 'td_', da: 'da_' }[group];
        const own = prefix ? hits.filter((m) => m.id.startsWith(prefix) || m.id === 'atencion') : hits;
        return (own.length ? own : hits).map((m) => m.id);
      }
    }
    const nm = norm(motivo);
    if (!nm || /^(otro|outro)/.test(nm)) return null;
    const dash = DASHBOARD[nm];
    if (dash && dash[brand]) return dash[brand];
    for (const [re, ids] of KEYWORDS[group] || []) if (re.test(nm)) return ids;
    return null;
  }

  // "Mexico", "México", "MX" -> "MX".
  const COUNTRIES = { argentina: 'AR', chile: 'CL', mexico: 'MX', colombia: 'CO', brasil: 'BR', brazil: 'BR', uruguay: 'UY', peru: 'PE', paraguay: 'PY', ecuador: 'EC',
    bolivia: 'BO', venezuela: 'VE', 'costa rica': 'CR', panama: 'PA', guatemala: 'GT', 'dominican republic': 'DO', 'republica dominicana': 'DO', spain: 'ES', espana: 'ES',
    'united states': 'US', 'estados unidos': 'US', honduras: 'HN', 'el salvador': 'SV', nicaragua: 'NI' };
  const countryCode = (v) => { const n = norm(v); if (/^[a-z]{2}$/.test(n)) return n.toUpperCase(); return COUNTRIES[n] || ''; };

  const first = (row, idx) => { for (const i of idx) { const v = row[i]; if (v && v.trim()) return v.trim(); } return ''; };
  const find = (head, re, not) => head.map((h, i) => [norm(h), i]).filter(([h]) => re.test(h) && !(not && not.test(h))).map(([, i]) => i);

  // Tally export (or any CSV) -> cases.
  function fromTable(head, rows, fileName, taxonomy) {
    const scoreCol = find(head, /^cuan probable|^qual e a probabilidade|^score$|^puntaje$|^nps$|^ltr$|^nota$/)[0];
    if (scoreCol === undefined) return { cases: [], note: `${fileName}: no encontré la columna del puntaje` };
    const group = groupOf(fileName, head[scoreCol]);
    const brand = group === 'saas-deli' ? 'deli' : 'fudo';
    const subCols = find(head, /por el que seleccionaste|por que voce selecionou|que selecionou|voce escolheu|^submotivo$|^sub$/);
    const motCols = find(head, /principal motivo|principal aspecto|principal razao|qual e o principal|^motivo$|^mot$/, /por el que seleccionaste|selecionou|voce escolheu/);
    const comCols = find(head, /cuentanos|cuentenos|contanos|conte nos|conte mais|lamentamos que|nos alegra que|^comentario$|^comment$|^comentarios$|^texto$/, /sugerencia|sugest/);
    const sugCols = find(head, /sugerencia|sugest/);
    const accCol = find(head, /^account id$|^account_id$|^cuenta$/)[0];
    const ctyCol = find(head, /respondent s country|^pais$|^country$/)[0];
    const cases = [];
    for (const r of rows) {
      const score = Number(String(r[scoreCol] || '').trim());
      if (!Number.isInteger(score) || score < 0 || score > 10) continue;
      let text = first(r, comCols), source = 'comentario';
      if (!text) { text = first(r, sugCols); source = 'sugerencia'; }
      const motivo = first(r, motCols), sub = first(r, subCols);
      const country = countryCode(ctyCol !== undefined ? r[ctyCol] : '') || (brand === 'deli' ? 'BR' : '');
      // Everyone in a product questionnaire uses that product; the rest is unknown.
      const acct = brand === 'deli' ? 'none' : { fp: group === 'fp' ? true : null, td: group === 'td' ? true : null, da: group === 'da' ? true : null };
      cases.push({
        brand, group, text, score, country, acct, real: true, source, account_id: accCol !== undefined ? String(r[accCol] || '') : '',
        tag: `Real · ${group}${source === 'sugerencia' ? ' · sugerencia' : ''}`,
        declared: motivo || sub ? { label: motivo || '(sin motivo)', sub, topics: topicsFor(brand, group, motivo, sub, taxonomy) } : null,
        expect: {},
      });
    }
    return { cases, note: `${fileName}: ${cases.length} respuestas (${group})` };
  }

  // Objects (JSON files): truth files of simulate-prepare.js or a list of {comment, score, ...}.
  function fromObjects(list, fileName, taxonomy) {
    const keys = [...new Set(list.flatMap((o) => Object.keys(o)))];
    const head = keys;
    const rows = list.map((o) => keys.map((k) => (o[k] && typeof o[k] === 'object' ? '' : String(o[k] ?? ''))));
    const out = fromTable(head, rows, fileName, taxonomy);
    // Truth files carry the questionnaire and the account products: keep them.
    out.cases.forEach((c, i) => {
      const o = list.filter((x) => Number.isInteger(Number(x.score ?? x.puntaje)))[i] || {};
      if (o.group) { c.group = o.group; c.brand = o.brand || c.brand; c.tag = `Real · ${o.id || ''} · ${o.group}`; }
      if (o.account && typeof o.account === 'object') c.acct = { fp: o.account.fp ?? null, td: o.account.td ?? null, da: o.account.da ?? null };
      if (o.mot) c.declared = { label: o.mot, sub: o.sub || '', topics: topicsFor(c.brand, c.group, o.mot, o.sub, taxonomy) };
    });
    return out;
  }

  function read(text, fileName, taxonomy) {
    const t = text.trim();
    if (t.startsWith('[') || t.startsWith('{')) {
      let data = JSON.parse(t);
      if (!Array.isArray(data)) data = data.rows || data.data || Object.values(data).find(Array.isArray) || [];
      return fromObjects(data, fileName, taxonomy);
    }
    const { head, rows } = parseCsv(text);
    return fromTable(head, rows, fileName, taxonomy);
  }

  root.NPS_IMPORT = { read, parseCsv, topicsFor, groupOf };
})(typeof window !== 'undefined' ? window : globalThis);
