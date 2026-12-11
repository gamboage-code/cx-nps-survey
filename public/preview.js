// Preview panel: runs the real survey (index.html) inside an iframe in sandbox mode and shows what happens behind it.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const frame = $('nps-frame'), events = $('events'), summary = $('summary');
  const STORE = 'nps-preview-settings';

  // Test cases (scenario + expected result) live in preview-cases.js so they can be edited without touching this file.
  const CASES = window.NPS_CASES || { fudo: [], deli: [] };
  const REVIEWS = { fudo: [['', 'Al azar (como en producción)'], ['g2', 'G2']], deli: [['', 'Al azar (como en producción)'], ['google', 'Google']] };

  // ---- settings ----
  const defaults = { brand: 'fudo', country: 'AR', rol: 'Administrador', review: '', acct: 'sim', fp: 'si', td: 'si', da: 'no', plan: '', modules: '', account_id: '12345', view: 'desktop' };
  let S = { ...defaults, ...JSON.parse(localStorage.getItem(STORE) || '{}') };
  const key = () => sessionStorage.getItem('nps-preview-key') || localStorage.getItem('nps-preview-key') || '';

  document.querySelectorAll('.tri').forEach((el) => {
    const k = el.dataset.k;
    el.insertAdjacentHTML('beforeend', `<div class="seg" role="radiogroup" aria-label="${esc(el.textContent)}">${[['si', 'Sí'], ['no', 'No'], ['', '?']].map(([v, l]) =>
      `<label><input type="radio" name="${k}" value="${v}"><span>${l}</span></label>`).join('')}</div>`);
  });

  function fillForm() {
    for (const id of ['brand', 'country', 'rol', 'plan', 'modules', 'account_id']) $(id).value = S[id];
    $('review').innerHTML = REVIEWS[S.brand].map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
    $('review').value = REVIEWS[S.brand].some(([v]) => v === S.review) ? S.review : '';
    for (const name of ['acct', 'fp', 'td', 'da', 'view']) { const r = document.querySelector(`input[name=${name}][value="${S[name]}"]`); if (r) r.checked = true; }
    $('acct-sim').hidden = S.acct !== 'sim';
    $('acct-base').hidden = S.acct !== 'base';
    document.querySelectorAll('.tri').forEach((el) => { el.style.display = S.brand === 'deli' ? 'none' : ''; }); // Deli has no product context
    $('key').value = key();
    $('cases').innerHTML = CASES[S.brand].map((c, i) => `<button class="case" data-i="${i}" title="Pensado para puntaje ${c.score}"><small>${esc(c.tag)} · puntaje ${c.score}</small>${esc(c.text)}</button>`).join('');
    $('device').classList.toggle('mobile', S.view === 'mobile');
    $('modal-title').textContent = `Modal de Userpilot · ${S.view === 'mobile' ? '375 px' : 'escritorio'}`;
  }

  function readForm() {
    for (const id of ['brand', 'country', 'rol', 'review', 'plan', 'modules', 'account_id']) S[id] = $(id).value.trim();
    for (const name of ['acct', 'fp', 'td', 'da', 'view']) { const r = document.querySelector(`input[name=${name}]:checked`); if (r) S[name] = r.value; }
    localStorage.setItem(STORE, JSON.stringify(S));
  }

  // ---- the survey ----
  function load() {
    const p = new URLSearchParams({ sandbox: '1', brand: S.brand, country: S.country, rol: S.rol, email: 'preview@test.local', acct: S.acct });
    if (S.review) p.set('review', S.review);
    if (key()) p.set('key', key());
    if (S.acct === 'base') p.set('account_id', S.account_id);
    else p.set('account_id', 'preview');
    if (S.acct === 'sim') for (const k of ['fp', 'td', 'da', 'plan', 'modules']) if (S[k]) p.set(k, S[k]);
    frame.src = '/?' + p.toString();
    summary.innerHTML = '';
    add('screen', `Nueva respuesta · ${S.brand === 'deli' ? 'Deli' : 'Fudo'} · ${S.country} · cuenta ${S.acct === 'sim' ? 'simulada' : S.acct === 'base' ? S.account_id + ' (base)' : 'desconocida'}`);
  }

  // ---- log ----
  const time = () => new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function add(cls, html) {
    events.insertAdjacentHTML('afterbegin', `<li class="ev ${cls}"><span class="when">${time()}</span>${html}</li>`);
  }
  const json = (o) => esc(JSON.stringify(o, null, 2));
  const yn = (v) => (v === true ? 'sí' : v === false ? 'no' : '?');

  const STEP = { score: 'Puntaje', followup: 'Respuesta a la repregunta', review_shown: 'Se mostró la reseña', review_click: 'Clic en la reseña', comment: 'Comentario' };
  function rowsHtml(rows, tab) {
    if (!rows || !rows.length) return '';
    return rows.map((r) => {
      const keep = Object.entries(r).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false);
      return `<details><summary>Fila que se guardaría en «${tab}»${r.step ? ' · ' + esc(STEP[r.step] || r.step) : r.team ? ' · ' + esc(r.team) : ''}</summary><pre>${json(Object.fromEntries(keep))}</pre></details>`;
    }).join('');
  }

  function classifyCard(d, followup) {
    if (d.empty) return '<div class="card"><h4>Comentario vacío</h4><div class="verdict no">Omitió el comentario: va directo al cierre, sin repregunta.</div></div>';
    const cls = d.classifier === 'error' ? 'bad' : d.followup_shown ? 'ok' : 'no';
    const pct = Math.round(d.confidence * 100), thr = Math.round(d.threshold * 100);
    const a = d.account;
    const f = d.flags || {};
    return `<div class="card">
      <h4>Clasificación del comentario</h4>
      <div class="verdict ${cls}">${esc(d.why)}</div>
      <div class="hint">Confianza ${pct}% · umbral ${thr}%</div>
      <div class="conf" title="Confianza ${pct}%, umbral ${thr}%"><i style="width:${pct}%"></i><u style="left:${thr}%"></u></div>
      <dl class="kv">
        <dt>Motivos</dt><dd>${d.motivos.length ? `<div class="chips">${d.motivos.map((m) => `<span class="chip">${esc(m.label)} <code>${esc(m.id)}</code></span>`).join('')}</div>` : '—'}</dd>
        <dt>Positivo</dt><dd>${(d.positives || []).length ? d.positives.map((id) => `<code>${esc(id)}</code>`).join(' ') : '—'}</dd>
        <dt>Negativo</dt><dd>${(d.negatives || []).length ? d.negatives.map((id) => `<code>${esc(id)}</code>`).join(' ') : '—'}${d.missing_feature ? ' · pide una función que no existe' : ''}</dd>
        <dt>Repregunta</dt><dd>${({ negative: 'sobre lo negativo (lista de problemas)', positive: 'sobre lo positivo (lista de lo que valora)', feature: 'abierta: qué necesita y cómo se lo imagina', none: 'ninguna' })[d.ask] || '—'}</dd>
        <dt>Cuenta</dt><dd>${esc(d.account_source)}${a ? ` · FP ${yn(a.fp)} · TD ${yn(a.td)} · Apps ${yn(a.da)}${a.plan ? ' · plan ' + esc(a.plan) : ''}${a.country ? ' · ' + esc(a.country) : ''}` : ''}</dd>
        <dt>País</dt><dd>${esc(d.country || '—')}</dd>
        <dt>Flags</dt><dd><div class="chips">
          <span class="chip ${f.needs_support ? 'on' : ''}">Soporte: ${f.needs_support ? 'sí' : 'no'}</span>
          <span class="chip ${f.needs_commercial ? 'on' : ''}">Comercial: ${f.needs_commercial ? esc(f.commercial_type) : 'no'}</span></div>
          ${f.support_reason ? `<div class="hint">Soporte: ${esc(f.support_reason)}</div>` : ''}${f.commercial_reason ? `<div class="hint">Comercial: ${esc(f.commercial_reason)}</div>` : ''}</dd>
        <dt>Clasificador</dt><dd><code>${esc(d.classifier)}</code>${d.classifier === 'keywords-dev' ? ' <span class="hint">(sin ANTHROPIC_API_KEY: palabras clave, solo para probar el flujo)</span>' : ''}${d.error ? `<div class="hint">${esc(d.error)}</div>` : ''}</dd>
      </dl>
      ${d.shown.length ? `<div class="hint" style="margin-top:10px">${followup ? 'Opciones de la repregunta (en este orden de relevancia; al cliente se le mezclan):' : 'Opciones que habría mostrado:'}</div>
        ${d.shown.map((t) => `<b style="font-size:13px">${esc(t.motivo_label)}</b><ul>${t.options.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>`).join('')}` : ''}
      ${d.actions.length ? `<div class="hint" style="margin-top:10px">Tareas que se crearían en «Acciones»: ${d.actions.map((x) => `<b>${esc(x.team)}</b> (${esc(x.type)})`).join(', ')}</div>` : ''}
      <details><summary>Prompt enviado al modelo</summary><pre>${esc(d.prompt)}</pre></details>
      <details><summary>Respuesta cruda del modelo</summary><pre>${json(d.raw)}</pre></details>
      ${rowsHtml(d.recorded, 'Eventos')}${rowsHtml(d.actions, 'Acciones')}
    </div>`;
  }

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data) return;
    const m = e.data;
    if (m.type === 'nps-height') { frame.style.height = Math.max(320, m.height) + 'px'; return; }
    if (m.type !== 'nps-debug') return;
    if (m.kind === 'screen') return add('screen', esc(m.text));
    if (m.kind === 'note') return add('note', esc(m.text));
    if (m.kind !== 'call') return;
    const { path, request, status, response } = m;
    if (status !== 200) {
      const hint = status === 403 ? 'El servidor rechazó el modo preview: en Vercel hace falta la variable PREVIEW_KEY y la misma clave en el panel.' : 'Error del servidor.';
      return add('err', `<b class="k">/api/${esc(path)} · ${status || 'sin conexión'}</b>${esc(hint)}<details><summary>Detalle</summary><pre>${json({ request, response })}</pre></details>`);
    }
    if (path === 'classify' && request.preview) return add('', `<b class="k">Precarga mientras escribe</b>Clasifica en segundo plano para que la repregunta esté lista al enviar. No guarda nada.`);
    if (path === 'classify') {
      const card = classifyCard(response.debug || {}, response.followup);
      summary.innerHTML = card;
      return add('', `<b class="k">Comentario enviado</b>${esc(request.comment || '(vacío)')}${rowsHtml((response.debug || {}).recorded, 'Eventos')}`);
    }
    const what = request.step === 'score' ? `Puntaje ${request.score}`
      : request.step === 'followup' ? `Eligió: ${(request.selections || []).map((s) => s.submotivo_id).join(', ') || '—'}${request.other_text ? ` · «${esc(request.other_text)}»` : ''}`
      : request.step === 'review_shown' ? `Reseña ofrecida: ${request.review_target}` : request.step === 'review_click' ? `Clic en la reseña: ${request.review_target}` : request.step;
    add('', `<b class="k">${esc(STEP[request.step] || request.step)}</b>${esc(what)}${rowsHtml((response.debug || {}).recorded, 'Eventos')}`);
  });

  // ---- run every case at once ----
  // Each case goes straight to /api/classify in preview mode with its own score and account, and the result is compared with `expect`.
  let lastRun = [];
  const acctText = (a) => (a === 'none' ? 'cuenta desconocida'
    : ['fp', 'td', 'da'].map((k) => `${{ fp: 'FP', td: 'TD', da: 'Apps' }[k]} ${yn(a[k])}`).join(' · ') + (a.plan ? ` · plan ${a.plan}` : '') + (a.modules ? ` · ${a.modules}` : ''));
  const COMM = { churn: 'baja', feature: 'feature', location: 'nuevo local' };

  function expectText(x) {
    const out = [];
    if (x.followup !== undefined) out.push(x.followup ? 'muestra repregunta' : 'sin repregunta');
    if (x.all) out.push('todos: ' + x.all.join(', '));
    if (x.any) out.push('alguno: ' + x.any.join(', '));
    if (x.none) out.push('ninguno: ' + x.none.join(', '));
    if (x.support !== undefined) out.push('soporte ' + (x.support ? 'sí' : 'no'));
    if (x.commercial !== undefined) out.push('comercial ' + (x.commercial ? COMM[x.commercial] : 'no'));
    return out;
  }

  // Returns the list of failed checks (empty = OK).
  function check(x, d) {
    const got = new Set((d.motivos || []).map((m) => m.id));
    const f = d.flags || {};
    const fails = [];
    if (d.classifier === 'error') fails.push('el clasificador falló: ' + (d.error || ''));
    if (x.followup !== undefined && x.followup !== d.followup_shown) fails.push(x.followup ? 'no mostró la repregunta' : 'mostró repregunta y no debía');
    if (x.all) { const miss = x.all.filter((id) => !got.has(id)); if (miss.length) fails.push('faltó: ' + miss.join(', ')); }
    if (x.any && !x.any.some((id) => got.has(id))) fails.push('no infirió ninguno de: ' + x.any.join(', '));
    if (x.none) { const bad = x.none.filter((id) => got.has(id)); if (bad.length) fails.push('infirió y no debía: ' + bad.join(', ')); }
    if (x.support !== undefined && x.support !== !!f.needs_support) fails.push(x.support ? 'no marcó soporte' : 'marcó soporte y no debía');
    if (x.commercial !== undefined) {
      const gotC = f.needs_commercial ? f.commercial_type : false;
      if (gotC !== x.commercial) fails.push(`comercial: esperado ${x.commercial ? COMM[x.commercial] : 'no'}, obtuvo ${gotC ? COMM[gotC] || gotC : 'no'}`);
    }
    return fails;
  }

  async function runCase(c, i) {
    const country = S.brand === 'deli' ? 'BR' : S.country;
    const body = {
      sandbox: true, preview_key: key(), brand: S.brand, country, rol: S.rol, email: 'preview@test.local', account_id: 'preview',
      response_id: 'batch-' + Date.now().toString(36) + '-' + i + '-' + Math.random().toString(36).slice(2, 8),
      score: c.score, comment: c.text, sandbox_account: c.acct === 'none' ? null : { ...c.acct, country },
    };
    const t0 = performance.now();
    try {
      const res = await fetch('/api/classify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      const ms = Math.round(performance.now() - t0);
      if (!res.ok) return { c, ms, fails: [res.status === 403 ? 'el servidor rechazó el modo preview (falta PREVIEW_KEY)' : 'error del servidor ' + res.status], d: null };
      return { c, ms, d: j.debug, followup: j.followup, fails: check(c.expect || {}, j.debug || {}) };
    } catch (err) {
      return { c, ms: 0, fails: ['sin conexión: ' + err.message], d: null };
    }
  }

  function gotText(r) {
    const d = r.d;
    if (!d) return '—';
    const f = d.flags || {};
    return [
      d.motivos.length ? d.motivos.map((m) => m.id).join(', ') : 'sin motivo',
      `conf. ${Math.round(d.confidence * 100)}%`,
      d.followup_shown ? 'muestra repregunta' : 'sin repregunta',
      f.needs_support ? 'soporte sí' : '', f.needs_commercial ? 'comercial ' + (COMM[f.commercial_type] || f.commercial_type) : '',
    ].filter(Boolean);
  }

  function renderBatch() {
    const only = $('only-fail').checked;
    const done = lastRun.filter(Boolean);
    const ok = done.filter((r) => !r.fails.length).length;
    const classifier = (done.find((r) => r.d) || {}).d?.classifier || '';
    $('batch-score').innerHTML = !done.length ? '' : `<span class="big ${ok === done.length ? 'ok' : 'bad'}">${ok}/${done.length} OK</span>
      ${done.length < lastRun.length ? `<span class="hint">corriendo… ${done.length} de ${lastRun.length}</span>` : ''}
      ${classifier === 'keywords-dev' ? '<span class="warnbox">Clasificador por palabras clave (no hay ANTHROPIC_API_KEY en este servidor): los fallos de motivos y flags no dicen nada de Claude, solo sirven para probar el flujo.</span>' : classifier ? `<span class="hint">Clasificador: <code>${esc(classifier)}</code></span>` : ''}`;
    $('batch-rows').innerHTML = lastRun.map((r, i) => {
      const c = CASES[S.brand][i];
      if (!r) return `<tr class="pending"><td><span class="spin-s"></span></td><td><b>${esc(c.tag)}</b><div>${esc(c.text)}</div></td><td colspan="3" class="hint">esperando…</td></tr>`;
      if (only && !r.fails.length) return '';
      const pass = !r.fails.length;
      return `<tr class="${pass ? 'pass' : 'fail'}" data-i="${i}">
        <td class="mark">${pass ? '✓' : '✗'}</td>
        <td><b>${esc(c.tag)}</b><div>${esc(c.text)}</div><div class="hint">puntaje ${c.score} · ${r.ms} ms</div></td>
        <td class="hint">${esc(acctText(c.acct))}</td>
        <td>${expectText(c.expect || {}).map((t) => `<div>${esc(t)}</div>`).join('')}</td>
        <td>${(Array.isArray(gotText(r)) ? gotText(r) : [gotText(r)]).map((t) => `<div>${esc(t)}</div>`).join('')}
          ${r.fails.map((t) => `<div class="why">✗ ${esc(t)}</div>`).join('')}
          ${r.d ? `<details><summary>Ver detalle</summary>${classifyCard(r.d, r.followup)}</details>` : ''}</td>
      </tr>`;
    }).join('');
  }

  async function runAll() {
    readForm();
    const list = CASES[S.brand];
    lastRun = list.map(() => null);
    $('batch').hidden = false;
    $('batch-sub').textContent = `${list.length} casos de ${S.brand === 'deli' ? 'Deli' : 'Fudo'} · país ${S.brand === 'deli' ? 'BR' : S.country} · cada caso usa su propio puntaje y cuenta · nada se guarda en la hoja`;
    $('batch-rerun').disabled = true;
    renderBatch();
    let next = 0;
    const worker = async () => { while (next < list.length) { const i = next++; lastRun[i] = await runCase(list[i], i); renderBatch(); } };
    await Promise.all([worker(), worker(), worker()]); // three at a time: fast, without hammering the API
    $('batch-rerun').disabled = false;
    const ok = lastRun.filter((r) => !r.fails.length).length;
    add(ok === lastRun.length ? 'screen' : 'note', `Corrida de casos: ${ok}/${lastRun.length} OK`);
  }

  function copyResults() {
    const lines = [`Corrida NPS · ${S.brand} · ${new Date().toLocaleString('es-AR')} · ${lastRun.filter((r) => r && !r.fails.length).length}/${lastRun.length} OK`];
    lastRun.forEach((r, i) => {
      if (!r) return;
      const c = CASES[S.brand][i];
      lines.push(`${r.fails.length ? '✗' : '✓'} [${c.tag}] "${c.text}" (puntaje ${c.score}; ${acctText(c.acct)})`);
      if (r.fails.length) { lines.push('    obtuvo: ' + [].concat(gotText(r)).join(' · ')); r.fails.forEach((t) => lines.push('    ✗ ' + t)); }
    });
    navigator.clipboard.writeText(lines.join('\n')).then(() => { $('batch-copy').textContent = 'Copiado ✓'; setTimeout(() => { $('batch-copy').textContent = 'Copiar resultados'; }, 1500); });
  }

  $('run-all').addEventListener('click', runAll);
  $('batch-rerun').addEventListener('click', runAll);
  $('batch-close').addEventListener('click', () => { $('batch').hidden = true; });
  $('only-fail').addEventListener('change', renderBatch);
  $('batch-copy').addEventListener('click', copyResults);

  // ---- wiring ----
  $('panel').addEventListener('change', (e) => {
    if (e.target.id === 'key') return;
    const brandBefore = S.brand;
    readForm();
    if (S.brand !== brandBefore && (S.brand === 'deli') !== (S.country === 'BR')) { S.country = S.brand === 'deli' ? 'BR' : 'AR'; localStorage.setItem(STORE, JSON.stringify(S)); }
    fillForm();
    load();
  });
  document.querySelectorAll('input[name=view]').forEach((r) => r.addEventListener('change', () => { readForm(); fillForm(); }));
  $('key').addEventListener('change', () => { localStorage.setItem('nps-preview-key', $('key').value.trim()); load(); });
  $('restart').addEventListener('click', load);
  $('clear').addEventListener('click', () => { events.innerHTML = ''; summary.innerHTML = ''; });
  $('cases').addEventListener('click', (e) => {
    const b = e.target.closest('.case');
    if (b) frame.contentWindow.postMessage({ type: 'nps-fill', comment: CASES[S.brand][b.dataset.i].text }, location.origin);
  });

  // Shared with preview-agent.js.
  window.NPS_PREVIEW = { check, classifyCard, acctText, expectText, key, settings: () => ({ ...S }), esc };

  fillForm();
  load();
})();
