// Request logic shared by the Vercel functions (api/) and the local dev server.
const crypto = require('crypto');
const taxonomy = require('./taxonomy.json');
const config = require('./config');
const { classify, buildPrompt } = require('./classify');
const { record, recordAction } = require('./storage');
const { lookup, countryCode } = require('./accounts');
const { markAnswered } = require('./userpilot');

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const segmentOf = (s) => (s >= 9 ? 'promotor' : s >= 7 ? 'neutro' : 'detractor');
const COMMERCIAL_TYPES = { churn: 'Se va', feature: 'Funcionalidad que no tiene', location: 'Nuevo local' };
const oneLine = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const multiLine = (v, n) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n);

// Preview mode (public/preview.html): the survey runs exactly as for a customer, but nothing is written to the sheet, the account can be
// simulated, and every answer carries `debug` with what the customer never sees (inferred topics, confidence, flags, the rows that would
// have been saved). Always allowed on the local dev server; on Vercel only with the PREVIEW_KEY environment variable and the same key.
function sandboxOf(body) {
  if (!body || body.sandbox !== true) return null;
  const key = process.env.PREVIEW_KEY;
  if (process.env.VERCEL && !(key && body.preview_key === key)) throw new HttpError(403, 'preview_key');
  // sandbox_account: "base" = look the account_id up in the real base; null = unknown account (no context); an object = simulated account.
  const a = body.sandbox_account;
  let account = null;
  if (a === 'base') account = 'base';
  else if (a && typeof a === 'object') {
    const tri = (v) => (v === true || v === false ? v : null);
    account = { fp: tri(a.fp), td: tri(a.td), da: tri(a.da), country: countryCode(a.country), plan: oneLine(a.plan, 60), modules: oneLine(a.modules, 300) };
  }
  return { account, rows: [], actions: [] };
}

// Where rows go: the sheet, or (preview) a list that is returned to the page instead.
const sinkOf = (sb) => (sb
  ? { record: (row) => { sb.rows.push(row); return Promise.resolve({ stored: 'preview' }); }, recordAction: (row) => { sb.actions.push(row); return Promise.resolve({ stored: 'preview' }); } }
  : { record, recordAction });

// Fields every event carries. Throws HttpError on anything that is not a well-formed request.
function common(body, headers, sb) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'body');
  const brand = String(body.brand || '');
  if (!config.brands[brand]) throw new HttpError(400, 'brand');
  const response_id = oneLine(body.response_id, 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(response_id)) throw new HttpError(400, 'response_id');
  const score = Number(body.score);
  if (!Number.isInteger(score) || score < 0 || score > 10) throw new HttpError(400, 'score');
  // The account id comes from Userpilot through the URL. If it did not arrive we still keep the answer, but flag it.
  let account_id = oneLine(body.account_id, 64);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(account_id)) account_id = '';
  const clean = (v, n) => { const s = oneLine(v, n); return s.startsWith('{') ? '' : s; }; // unresolved {placeholder}
  return {
    timestamp: new Date().toISOString(), response_id, brand, lang: config.brands[brand].lang,
    // In preview the country chosen in the panel wins over the one guessed from the IP address.
    country: oneLine((sb && body.country) || headers['x-vercel-ip-country'] || body.country, 2).toUpperCase(),
    account_id, account_id_missing: !account_id, email: clean(body.email, 120), rol: clean(body.rol, 40),
    score, segment: segmentOf(score),
  };
}

// The comment is classified while the customer is still typing (preview requests), so by the time they press "Enviar" the answer is
// usually ready. Results are kept for a few minutes, keyed by everything that influences them; a request that arrives while the same
// classification is still running waits for that one instead of starting another. A miss just means the customer waits as before.
const CACHE_TTL_MS = 3 * 60 * 1000;
const cache = new Map();
function inference(base, comment, sb) {
  const simulated = sb && sb.account !== 'base' ? sb.account : undefined; // preview: the account from the panel (null = unknown)
  const key = crypto.createHash('sha1').update([base.brand, base.score, base.country, base.account_id, JSON.stringify(simulated), comment].join('|')).digest('hex');
  const now = Date.now();
  for (const [k, v] of cache) if (now - v.at > CACHE_TTL_MS) cache.delete(k);
  const hit = cache.get(key);
  if (hit) return hit.p;
  const p = (async () => {
    // What the sampling base says about the account (products, plan, modules, country). Unknown account -> the classifier gets no account
    // context and relies on the text. The base's country wins over the one guessed from the IP address.
    const account = simulated !== undefined ? simulated : await lookup(base.account_id);
    const country = (account && account.country) || base.country;
    const r = await classify({ brand: base.brand, score: base.score, comment, country, account: account || undefined });
    if (r.classifier === 'error') cache.delete(key); // never keep a failure
    return { ...r, account, country };
  })();
  cache.set(key, { at: now, p });
  return p;
}

// Step 2: the comment. Returns ONLY what the customer may see; the internal flags stay on the server.
// `after(promise)` lets the caller finish the sheet write once the answer is already on its way to the customer.
async function classifyHandler(body, headers, after = (p) => { p.catch(() => {}); }) {
  const sb = sandboxOf(body);
  const { record, recordAction } = sinkOf(sb);
  const base = common(body, headers, sb);
  const comment = multiLine(body.comment, 2000);
  const comment_words = comment.split(/\s+/).filter(Boolean).length;
  // Reaching the comment step (written or skipped) counts as having answered: Userpilot stops showing the survey to that account.
  if (!sb && body.preview !== true) after(markAnswered(base.account_id, base.timestamp));
  if (!comment) {
    after(record({ ...base, step: 'comment', comment: '', comment_words: 0, followup_shown: false }));
    return sb ? { followup: null, debug: { empty: true, recorded: sb.rows, actions: sb.actions } } : { followup: null };
  }
  const r = await inference(base, comment, sb);
  if (body.preview === true) return { preview: true }; // warm-up while typing: nothing is recorded and nothing is shown
  const shown = r.confidence >= config.CONFIDENCE_MIN && r.shown.length > 0 && (r.ask === 'feature' || r.shown.some((t) => t.options.length > 0));
  const f = r.flags;
  const followup = shown
    // A single follow-up, always about sub-aspects: the options of the inferred topic(s), grouped by topic.
    // kind "feature": no options, an open question about the function the customer misses.
    ? { kind: r.ask, tone: r.tone, topics: r.shown.filter((t) => t.options.length || r.ask === 'feature').map((t) => ({ motivo_id: t.motivo.id, motivo_label: t.motivo.label, options: t.options.map(({ id, label }) => ({ id, label })) })) }
    : null;
  after(record({
    ...base, step: 'comment', comment, comment_words,
    motivo_id: r.motivos.map((m) => m.id).join('|'), motivo_label: r.motivos.map((m) => m.label).join(' | '), confidence: Number(r.confidence.toFixed(2)), followup_shown: shown,
    needs_support: f.needs_support, support_reason: f.support_reason, needs_commercial: f.needs_commercial, commercial_reason: f.commercial_reason,
    classifier: r.classifier,
    commercial_type: f.commercial_type, account_country: (r.account && r.account.country) || '', account_plan: (r.account && r.account.plan) || '',
    positive_ids: r.positives.join('|'), negative_ids: r.negatives.join('|'), followup_kind: shown ? r.ask : '', feature_request: r.missingFeature,
  }));
  // Flagged answers go to the work queue (tab Acciones), one row per team; a person reviews them and decides whether a ticket is created.
  // Nothing is opened automatically. An answer abandoned before the comment never gets here, so it never creates a task.
  const task = { timestamp: base.timestamp, response_id: base.response_id, country: r.country, account_id: base.account_id, email: base.email, plan: (r.account && r.account.plan) || '', score: base.score, comment };
  if (f.needs_support) after(recordAction({ ...task, team: 'Soporte', type: 'Sin resolver / sin ayuda', reason: f.support_reason }));
  if (f.needs_commercial) after(recordAction({ ...task, team: 'Comercial', type: COMMERCIAL_TYPES[f.commercial_type] || f.commercial_type, reason: f.commercial_reason }));
  if (!sb) return { followup };
  // Preview: why the follow-up was (or was not) shown, and everything that would have been saved.
  const why = r.classifier === 'error' ? 'El clasificador falló: el cliente no ve repregunta.'
    : r.classifier === 'sin-contenido' ? 'El comentario no tiene contenido (menos de 3 letras o sin vocales): no se consultó al modelo.'
    : !r.motivos.length ? (r.positives.length ? 'Solo elogia algo que no es atención, precio ni Fudo Pagos: no se repregunta.' : 'No infirió ningún motivo.')
    : r.confidence < config.CONFIDENCE_MIN ? `Confianza ${r.confidence.toFixed(2)} por debajo del umbral ${config.CONFIDENCE_MIN}.`
    : !shown ? 'Infirió motivo, pero ese motivo no tiene opciones para este tono o país.'
    : r.ask === 'feature' ? `Confianza ${r.confidence.toFixed(2)} ≥ ${config.CONFIDENCE_MIN}: pide una función que no existe, pregunta qué necesita y cómo se lo imagina.`
    : `Confianza ${r.confidence.toFixed(2)} ≥ ${config.CONFIDENCE_MIN}: muestra la repregunta sobre lo ${r.ask === 'positive' ? 'positivo' : 'negativo'}.`;
  return {
    followup,
    debug: {
      classifier: r.classifier, error: r.error || '', threshold: config.CONFIDENCE_MIN, confidence: r.confidence, followup_shown: shown, why,
      tone: r.tone, ask: r.ask, positives: r.positives, negatives: r.negatives, missing_feature: r.missingFeature, country: r.country,
      account: r.account, account_source: sb.account === 'base' ? (r.account ? 'base' : 'base (no está)') : sb.account ? 'simulada' : 'sin contexto',
      motivos: r.motivos.map((m) => ({ id: m.id, label: m.label })),
      shown: r.shown.map((t) => ({ motivo_id: t.motivo.id, motivo_label: t.motivo.label, options: t.options.map((o) => o.label.replace(/\*\*/g, '')) })),
      flags: f, raw: r.raw || null,
      prompt: buildPrompt({ brand: base.brand, score: base.score, comment, country: r.country, account: r.account || undefined }),
      recorded: sb.rows, actions: sb.actions,
    },
  };
}

const allOptions = (m) => [m.promoter, m.detractor].flatMap((l) => (Array.isArray(l) ? l : Object.values(l || {}).flat()));

// Steps 1 and 3 and the review click.
async function eventHandler(body, headers) {
  const sb = sandboxOf(body);
  const { record } = sinkOf(sb);
  const done = () => (sb ? { ok: true, debug: { recorded: sb.rows } } : { ok: true });
  const base = common(body, headers, sb);
  const step = String(body.step || '');
  if (step === 'score') { await record({ ...base, step }); return done(); }
  if (step === 'review_click' || step === 'review_shown') { // which site was offered, and whether the customer clicked it
    const target = oneLine(body.review_target, 20);
    await record({ ...base, step, review_target: target });
    return done();
  }
  // motivo_id may list several topics ("a|b"): the topics of the options that were offered.
  const topicsOf = (raw) => {
    const found = String(raw || '').split('|').slice(0, 5).map((id) => taxonomy[base.brand].motivos.find((m) => m.id === id));
    if (!found.length || found.some((m) => !m)) throw new HttpError(400, 'motivo_id');
    return found;
  };
  if (step === 'followup') {
    const found = topicsOf(body.motivo_id);
    const confirmed = body.confirmed === true;
    // Several sub-aspects can be ticked: `selections` is a list of {motivo_id, submotivo_id}; a single submotivo_id still works.
    const wanted = !confirmed ? [] : Array.isArray(body.selections) ? body.selections.slice(0, 12) : [{ motivo_id: found[0].id, submotivo_id: body.submotivo_id }];
    const subs = [];
    for (const s of wanted) {
      const m = found.find((x) => x.id === s.motivo_id);
      if (!m) continue;
      if (s.submotivo_id === 'otro' || s.submotivo_id === 'idea') { subs.push({ id: s.submotivo_id, label: '' }); continue; }
      const o = allOptions(m).find((x) => x.id === s.submotivo_id);
      if (o) subs.push({ id: o.id, label: o.label.replace(/\*\*/g, '') });
    }
    await record({
      ...base, step, motivo_id: found.map((m) => m.id).join('|'), motivo_label: found.map((m) => m.label).join(' | '), motivo_confirmed: confirmed,
      submotivo_id: subs.map((s) => s.id).join('|'), submotivo_label: subs.map((s) => s.label).filter(Boolean).join(' | '),
      other_text: confirmed && subs.some((s) => s.id === 'otro' || s.id === 'idea') ? multiLine(body.other_text, 500) : '',
    });
    return done();
  }
  throw new HttpError(400, 'step');
}

function configHandler(query, headers) {
  const brand = config.brands[query.brand];
  if (!brand) throw new HttpError(400, 'brand');
  return { name: brand.name, lang: brand.lang, reviews: brand.reviews, country: oneLine(headers['x-vercel-ip-country'], 2).toUpperCase() };
}

module.exports = { classifyHandler, eventHandler, configHandler, HttpError };
