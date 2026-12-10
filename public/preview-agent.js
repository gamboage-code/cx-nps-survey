// User agent for the preview: drives the real survey (index.html) in three iframes at once, behaving like different kinds of customers,
// and checks after every run that the flow did what it should (flow) and that the classifier said what we expect (classification).
// Sources: the edge cases in preview-edge.js, or real comments loaded from a local file (they never leave the browser).
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const P = window.NPS_PREVIEW;
  const esc = P.esc;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const WORKERS = 3;

  // ---- kinds of customer ----
  const PERSONAS = {
    normal: 'Normal: puntaje, comentario, primera opción, continuar',
    indeciso: 'Indeciso: elige otro puntaje, vuelve atrás y cambia',
    pausado: 'Pausado: escribe de a partes, con pausas (dispara la precarga)',
    otro: 'Otro aspecto: elige "Otro aspecto" y lo explica',
    doble: 'Ansioso: doble clic en Enviar',
    cambia: 'Cambia de idea: elige una opción y después otra (o varias)',
  };
  const NAMES = Object.keys(PERSONAS);

  // ---- real comments from local files (see preview-import.js) ----
  let realCases = [];
  const taxonomy = fetch('/api/taxonomy').then((r) => r.json()).catch(() => null);
  $('real-file').addEventListener('change', async () => {
    const files = [...$('real-file').files];
    if (!files.length) return;
    const tax = await taxonomy;
    const notes = [];
    realCases = [];
    for (const f of files) {
      try { const r = window.NPS_IMPORT.read(await f.text(), f.name, tax); realCases.push(...r.cases); notes.push(r.note); }
      catch (err) { notes.push(`${f.name}: no pude leerlo (${err.message})`); }
    }
    const withText = realCases.filter((c) => c.text);
    const withMot = withText.filter((c) => c.declared && c.declared.topics).length;
    $('real-info').textContent = `${notes.join(' · ')}. Con comentario: ${withText.length} (${withMot} con motivo declarado). Se toma una muestra al azar.`;
    document.querySelector('input[name=agent-src][value=real]').checked = true;
  });

  const edge = window.NPS_EDGE_CASES || [];
  $('edge-count').textContent = `(${edge.length}: ${edge.filter((c) => c.brand === 'fudo').length} Fudo, ${edge.filter((c) => c.brand === 'deli').length} Deli)`;

  // ---- the iframes ----
  const live = $('live');
  const slots = Array.from({ length: WORKERS }, (_, i) => {
    live.insertAdjacentHTML('beforeend', `<div class="slot"><div class="slot-cap" id="cap-${i}">libre</div><div class="slot-frame"><iframe id="ag-${i}" title="Agente ${i + 1}"></iframe></div></div>`);
    return { frame: $('ag-' + i), cap: $('cap-' + i), ctx: null };
  });
  window.addEventListener('message', (e) => {
    const slot = slots.find((s) => s.frame.contentWindow === e.source);
    if (!slot || !slot.ctx || !e.data || e.data.type !== 'nps-debug') return;
    slot.ctx.msgs.push(e.data);
  });

  function urlFor(c) {
    const S = P.settings();
    const p = new URLSearchParams({ sandbox: '1', brand: c.brand, country: c.country || (c.brand === 'deli' ? 'BR' : S.country), rol: 'Administrador', email: 'agente@test.local', account_id: 'preview', acct: c.acct === 'none' ? 'none' : 'sim' });
    if (P.key()) p.set('key', P.key());
    if (c.acct !== 'none') for (const k of ['fp', 'td', 'da']) if (c.acct[k] === true || c.acct[k] === false) p.set(k, c.acct[k] ? 'si' : 'no');
    if (c.acct !== 'none' && c.acct.plan) p.set('plan', c.acct.plan);
    if (c.acct !== 'none' && c.acct.modules) p.set('modules', c.acct.modules);
    return '/?' + p.toString() + '&_=' + Math.random().toString(36).slice(2);
  }

  // ---- hidden tab ----
  // Chrome slows the timers of a background tab to about one a minute, so every wait above would run out while the page
  // is fine. Time spent hidden does not count against a wait, and no new customer starts until the tab is visible again.
  let hiddenMs = 0, hiddenAt = document.hidden ? Date.now() : 0, pauses = 0;
  const hiddenSoFar = () => hiddenMs + (hiddenAt ? Date.now() - hiddenAt : 0);
  const visibleWaiters = [];
  document.addEventListener('visibilitychange', () => {
    const running = $('agent-run').disabled;
    if (document.hidden) { if (!hiddenAt) hiddenAt = Date.now(); if (running) pauses++; }
    else {
      if (hiddenAt) { hiddenMs += Date.now() - hiddenAt; hiddenAt = 0; }
      visibleWaiters.splice(0).forEach((r) => r());
    }
    if (running) render();
  });
  const whenVisible = () => (document.hidden ? new Promise((r) => visibleWaiters.push(r)) : Promise.resolve());

  async function waitFor(fn, ms, label) {
    const t0 = Date.now(), h0 = hiddenSoFar();
    while (Date.now() - t0 - (hiddenSoFar() - h0) < ms) { try { const v = fn(); if (v) return v; } catch { /* page still loading */ } await sleep(40); }
    throw new Error(label);
  }

  // ---- one customer ----
  async function runOne(slot, c, persona) {
    const ctx = { msgs: [], errors: [], picked: [], otherText: '', clickedReview: false, sawFollowup: null, steps: [] };
    const flow = []; // failed flow checks
    const t0 = performance.now(), h0 = hiddenSoFar();
    slot.cap.textContent = `${PERSONAS[persona].split(':')[0]} · ${c.text ? c.text.slice(0, 60) : '(sin comentario)'}`;
    const loaded = new Promise((r) => slot.frame.addEventListener('load', r, { once: true }));
    slot.frame.src = urlFor(c);
    await loaded;
    slot.ctx = ctx;
    const w = slot.frame.contentWindow, doc = () => slot.frame.contentDocument;
    w.addEventListener('error', (e) => ctx.errors.push(e.message || 'error'));
    w.addEventListener('unhandledrejection', (e) => ctx.errors.push('promesa: ' + String(e.reason)));
    w.alert = () => ctx.errors.push('se ejecutó alert()');
    const q = (sel) => doc().querySelector(sel);
    const qa = (sel) => [...doc().querySelectorAll(sel)];
    const clickScore = (n) => q(`input[name=score][value="${n}"]`).click();

    try {
      await waitFor(() => q('input[name=score]'), 8000, 'no cargó la pantalla del puntaje');
      const lang = doc().documentElement.lang;
      if (c.brand === 'deli' && lang !== 'pt-BR') flow.push('Deli no está en portugués');
      if (c.brand === 'fudo' && lang !== 'es') flow.push('Fudo no está en español');

      // step 1
      if (persona === 'indeciso') {
        clickScore(c.score === 10 ? 3 : 10);
        await waitFor(() => q('#ctext'), 3000, 'no pasó al comentario');
        q('#back').click();
        await waitFor(() => q('input[name=score]'), 3000, '"Volver" no regresó al puntaje');
      }
      clickScore(c.score);
      const ta = await waitFor(() => q('#ctext'), 3000, 'no pasó al comentario después del puntaje');
      if (persona === 'indeciso' && ta.value) flow.push('el comentario no arrancó vacío');

      // step 2: a person cannot type past the field's limit
      const typed = c.text.slice(0, ta.maxLength > 0 ? ta.maxLength : 2000);
      if (c.text && persona === 'pausado') {
        const parts = [typed.slice(0, Math.ceil(typed.length / 3)), typed.slice(0, Math.ceil((2 * typed.length) / 3)), typed];
        for (const part of parts) { ta.value = part; ta.dispatchEvent(new Event('input', { bubbles: true })); await sleep(1400); }
      } else if (c.text) { ta.value = typed; ta.dispatchEvent(new Event('input', { bubbles: true })); }
      const send = q('#send');
      if (!c.text && send.textContent.trim() === '') flow.push('el botón Omitir no tiene texto');
      send.click();
      // A real double click lands on whatever is on screen by then (the loading view), not on the old button.
      if (persona === 'doble') { const again = q('#send'); if (again) again.click(); }

      // between steps 2 and 3
      await waitFor(() => q('.opts') || q('svg.check'), 15000, 'quedó colgado después de enviar el comentario');
      const shownUi = !!q('.opts');
      ctx.sawFollowup = shownUi;

      // step 3
      if (shownUi && q('#other.idea')) {
        // Open question about a function the customer misses: type an idea and continue.
        const go = q('#go'), box = q('#other');
        if (!go.disabled) flow.push('"Continuar" habilitado sin escribir la idea');
        ctx.otherText = 'Prueba del agente: poder exportar los reportes a Excel';
        box.value = ctx.otherText; box.dispatchEvent(new Event('input', { bubbles: true }));
        ctx.picked = ['idea'];
        await sleep(30);
        if (go.disabled) flow.push('"Continuar" sigue deshabilitado después de escribir la idea');
        go.click();
        await waitFor(() => q('svg.check'), 4000, 'no llegó al cierre después de la repregunta');
      } else if (shownUi) {
        const inputs = qa('input[name=sub]');
        const go = q('#go');
        if (!go.disabled) flow.push('"Continuar" habilitado sin elegir nada');
        const realOpts = inputs.filter((i) => i.value !== 'otro');
        ctx.inputType = inputs[0] && inputs[0].type;
        if (persona === 'otro') {
          const other = inputs.find((i) => i.value === 'otro');
          other.click();
          await sleep(30);
          if (!go.disabled) flow.push('"Continuar" habilitado con "Otro aspecto" sin texto');
          const box = q('#other');
          if (box.offsetParent === null) flow.push('no aparece la caja para escribir el otro aspecto');
          ctx.otherText = 'Prueba del agente: la impresora de comandas';
          box.value = ctx.otherText; box.dispatchEvent(new Event('input', { bubbles: true }));
          ctx.picked = ['otro'];
        } else if (persona === 'cambia' && realOpts.length > 1) {
          realOpts[0].click(); realOpts[1].click();
          ctx.picked = inputs[0].type === 'radio' ? [realOpts[1].value] : [realOpts[0].value, realOpts[1].value];
        } else {
          realOpts[0].click();
          ctx.picked = [realOpts[0].value];
        }
        await sleep(30);
        if (go.disabled) flow.push('"Continuar" sigue deshabilitado después de elegir');
        go.click();
        await waitFor(() => q('svg.check'), 4000, 'no llegó al cierre después de la repregunta');
      }

      // closing
      await sleep(150);
      const link = q('a[data-target]');
      ctx.reviewTarget = link && link.dataset.target;
      if (link) { link.addEventListener('click', (e) => e.preventDefault()); link.click(); ctx.clickedReview = true; }
      await sleep(500); // last messages from the page
      // HTML in the comment must never become a real element.
      if (c.ui && c.ui.noHtml && (w.__xss || doc().querySelector('#app img[src="x"], #app script'))) flow.push('el HTML del comentario se ejecutó o se dibujó');
    } catch (err) {
      flow.push(err.message);
    }
    slot.ctx = null;
    return { c, persona, ms: Math.round(performance.now() - t0 - (hiddenSoFar() - h0)), ctx, flow };
  }

  // ---- checks on what the page sent and received ----
  function evaluate(r) {
    const { c, ctx, persona } = r;
    const flow = r.flow.slice();
    const calls = ctx.msgs.filter((m) => m.kind === 'call');
    const ev = (step) => calls.filter((m) => m.path === 'event' && m.request.step === step);
    const classify = calls.filter((m) => m.path === 'classify' && !m.request.preview);
    const bad = calls.filter((m) => m.status !== 200);
    if (bad.length) flow.push('respuestas con error del servidor: ' + bad.map((m) => `${m.path} ${m.status}`).join(', '));
    if (ctx.errors.length) flow.push('errores de JavaScript: ' + ctx.errors.slice(0, 2).join(' | '));
    const scores = ev('score');
    if (!scores.length) flow.push('no registró el puntaje');
    else if (scores[scores.length - 1].request.score !== c.score) flow.push(`el último puntaje registrado es ${scores[scores.length - 1].request.score}, no ${c.score}`);
    if (persona === 'indeciso' && scores.length < 2) flow.push('al cambiar el puntaje no lo volvió a registrar');
    if (classify.length !== 1) flow.push(`el comentario se envió ${classify.length} veces`);
    const cl = classify[classify.length - 1];
    const d = cl && cl.response && cl.response.debug;
    const fu = cl && cl.response && cl.response.followup;
    if (cl && cl.request.score !== c.score) flow.push('el comentario se envió con otro puntaje');
    if (cl && (cl.request.comment || '') !== c.text.slice(0, 2000).trim()) flow.push('el comentario llegó distinto de lo escrito');
    if (d && !d.empty) {
      if (ctx.sawFollowup !== null && ctx.sawFollowup !== !!d.followup_shown) flow.push(`la repregunta ${ctx.sawFollowup ? 'apareció' : 'no apareció'} pero el servidor dijo lo contrario`);
      if (!(d.confidence >= 0 && d.confidence <= 1)) flow.push('confianza fuera de 0..1');
      if (d.motivos.length > 3) flow.push('más de 3 motivos');
      if (fu) {
        const ids = new Set(d.motivos.map((m) => m.id));
        if (fu.topics.some((t) => !ids.has(t.motivo_id))) flow.push('mostró opciones de un motivo que no infirió');
        const n = fu.topics.reduce((a, t) => a + t.options.length, 0);
        if (fu.topics.length > 1 && n > 5) flow.push(`varios motivos con ${n} opciones (máximo 5)`);
        const want = fu.topics.length > 1 ? 'checkbox' : 'radio';
        if (fu.kind !== 'feature' && ctx.inputType && ctx.inputType !== want) flow.push(`con ${fu.topics.length} motivo(s) usó ${ctx.inputType === 'radio' ? 'elección única' : 'elección múltiple'}`);
      }
    }
    if (ctx.sawFollowup) {
      const f = ev('followup');
      if (f.length !== 1) flow.push(`la respuesta a la repregunta se registró ${f.length} veces`);
      else {
        const got = (f[0].request.selections || []).map((s) => s.submotivo_id).sort().join('|');
        if (got !== ctx.picked.slice().sort().join('|')) flow.push(`registró ${got || 'nada'} en vez de ${ctx.picked.join('|')}`);
        if (ctx.otherText && f[0].request.other_text !== ctx.otherText) flow.push('no registró el texto de "Otro aspecto"');
      }
    }
    const promoter = c.score >= 9;
    const hasSites = true; // Fudo and Deli both have at least one review site today
    if (promoter && hasSites && !ctx.reviewTarget && !r.flow.length) flow.push('promotor sin pedido de reseña');
    if (!promoter && ctx.reviewTarget) flow.push('pidió reseña a alguien que no es promotor');
    if (ctx.reviewTarget && !ev('review_shown').length) flow.push('no registró que mostró la reseña');
    if (ctx.clickedReview && !ev('review_click').length) flow.push('no registró el clic en la reseña');

    // classification
    let cls = [], verdict = '';
    if (d && !d.empty) {
      cls = P.check(c.expect || {}, d);
      if (c.real && c.declared && c.declared.topics) {
        // Everything the comment is about (what they value and what they dislike), not only what the follow-up asked.
        const found = [...new Set([...(d.positives || []), ...(d.negatives || []), ...d.motivos.map((m) => m.id)])];
        const hit = found.some((id) => c.declared.topics.includes(id));
        verdict = hit ? 'coincide' : found.length ? 'no coincide' : 'sin motivo';
      }
    }
    return { ...r, flowFails: flow, clsFails: cls, d, fu, verdict };
  }

  // ---- run ----
  let results = [], stop = false, total = 0;
  const sample = (list, n) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };

  async function run() {
    const src = document.querySelector('input[name=agent-src]:checked').value;
    let list = src === 'edge' ? edge : sample($('real-only-text').checked ? realCases.filter((c) => c.text) : realCases, Math.max(1, Number($('real-n').value) || 100));
    if (!list.length) { $('agent-score').innerHTML = '<span class="warnbox">Primero carga un archivo con comentarios.</span>'; return; }
    // Each case gets a persona; an empty comment always means "Omitir".
    const jobs = list.map((c, i) => ({ c, persona: c.text ? NAMES[i % NAMES.length] : 'normal' }));
    results = []; stop = false; total = jobs.length; pauses = 0;
    $('agent-run').disabled = true; $('agent-stop').disabled = false;
    render();
    let next = 0;
    await Promise.all(slots.map(async (slot) => {
      while (!stop && next < jobs.length) {
        if (document.hidden) { await whenVisible(); if (stop || next >= jobs.length) break; }
        const j = jobs[next++];
        results.push(evaluate(await runOne(slot, j.c, j.persona)));
        window.NPS_AGENT_RESULTS = results; // for inspection from the console
        render();
      }
      slot.cap.textContent = 'libre';
    }));
    $('agent-run').disabled = false; $('agent-stop').disabled = true;
    render();
  }

  // What the comparison really uses: the submotivo (when there is one) and the topic ids it maps to.
  const declaredText = (dc) => dc.label + (dc.sub ? ' › ' + dc.sub : '') + (dc.topics ? ` (= ${dc.topics.join(', ')})` : '');
  const COMM = { churn: 'baja', feature: 'feature', location: 'nuevo local' };
  const gotLine = (r) => {
    if (!r.d) return '—';
    if (r.d.empty) return 'sin comentario';
    const f = r.d.flags || {};
    const pn = (r.d.positives || []).map((id) => '+' + id).concat((r.d.negatives || []).map((id) => '−' + id));
    return [pn.length ? pn.join(', ') + (r.d.ask && r.d.ask !== 'none' ? ` · pregunta ${r.d.ask === 'feature' ? 'idea' : r.d.ask === 'positive' ? 'lo positivo' : 'lo negativo'}` : '')
      : r.d.motivos.length ? r.d.motivos.map((m) => m.id).join(', ') : 'sin motivo', `conf. ${Math.round(r.d.confidence * 100)}%`, r.d.followup_shown ? 'repregunta' : 'sin repregunta',
      f.needs_support ? 'soporte' : '', f.needs_commercial ? 'comercial ' + (COMM[f.commercial_type] || f.commercial_type) : ''].filter(Boolean).join(' · ');
  };

  function render() {
    const done = results.length;
    const flowOk = results.filter((r) => !r.flowFails.length).length;
    const withExp = results.filter((r) => !r.c.real && r.d && !r.d.empty && Object.keys(r.c.expect || {}).length);
    const clsOk = withExp.filter((r) => !r.clsFails.length).length;
    const vcount = (v) => results.filter((r) => r.verdict === v).length;
    const yes = vcount('coincide'), no = vcount('no coincide'), none = vcount('sin motivo');
    const commented = results.filter((r) => r.d && !r.d.empty);
    const shown = commented.filter((r) => r.d.followup_shown).length;
    const sup = results.filter((r) => r.d && r.d.flags && r.d.flags.needs_support).length;
    const com = results.filter((r) => r.d && r.d.flags && r.d.flags.needs_commercial).length;
    const classifier = (results.find((r) => r.d && r.d.classifier && r.d.classifier !== 'sin-contenido') || {}).d?.classifier || '';
    const avg = done ? Math.round(results.reduce((a, r) => a + r.ms, 0) / done) : 0;
    $('agent-score').innerHTML = !total ? '' : `
      <span class="big ${flowOk === done ? 'ok' : 'bad'}">Flujo ${flowOk}/${done}</span>
      ${withExp.length ? `<span class="big ${clsOk === withExp.length ? 'ok' : 'bad'}">Clasificación ${clsOk}/${withExp.length}</span>` : ''}
      ${yes + no + none ? `<span class="big mid">Coincide con el cliente ${yes}/${yes + no}</span><span class="hint">de los que tienen motivo inferido · ${no} no coinciden · ${none} sin motivo (aparte)</span>` : ''}
      <span class="hint">${done < total ? (document.hidden ? `en pausa (pestaña oculta)… ${done} de ${total}` : `corriendo… ${done} de ${total}`) : `${done} respuestas`}${pauses ? ` · se pausó ${pauses} ${pauses === 1 ? 'vez' : 'veces'} por pestaña oculta` : ''} · repregunta en ${commented.length ? Math.round((100 * shown) / commented.length) : 0}% de los comentarios · soporte ${sup} · comercial ${com} · ${avg} ms por respuesta</span>
      ${classifier === 'keywords-dev' ? '<span class="warnbox">Clasificador por palabras clave (no hay ANTHROPIC_API_KEY): el flujo se prueba igual, pero la clasificación no dice nada de Claude.</span>' : classifier ? `<span class="hint">Clasificador: <code>${esc(classifier)}</code></span>` : ''}`;
    const filter = document.querySelector('input[name=agent-filter]:checked').value;
    const rows = results.filter((r) => filter === 'all' || (filter === 'flow' && r.flowFails.length) || (filter === 'cls' && (r.clsFails.length || r.verdict === 'no coincide'))
      || (filter === 'flags' && r.d && r.d.flags && (r.d.flags.needs_support || r.d.flags.needs_commercial)));
    $('agent-rows').innerHTML = rows.map((r) => {
      const bad = r.flowFails.length || r.clsFails.length || r.verdict === 'no coincide';
      return `<tr class="${bad ? 'fail' : 'pass'}">
        <td class="mark">${bad ? '✗' : '✓'}</td>
        <td><b>${esc(r.persona)}</b><div class="hint">${esc(r.c.brand)} · puntaje ${r.c.score}${r.c.country ? ' · ' + esc(r.c.country) : ''}<br>${esc(P.acctText(r.c.acct))}<br>${r.ms} ms</div></td>
        <td><b>${esc(r.c.tag)}</b><div class="cmt">${esc(r.c.text || '(sin comentario)')}</div></td>
        <td>${r.flowFails.length ? r.flowFails.map((t) => `<div class="why">✗ ${esc(t)}</div>`).join('') : '<span class="okc">✓ todo bien</span>'}</td>
        <td><div>${esc(gotLine(r))}</div>
          ${r.c.declared ? `<div class="hint">El cliente marcó: ${esc(r.c.declared.label)}${r.c.declared.sub ? ' › ' + esc(r.c.declared.sub) : ''} ${r.verdict ? `· <b class="${r.verdict === 'coincide' ? 'okc' : 'why'}">${esc(r.verdict)}</b>` : ''}</div>` : ''}
          ${Object.keys(r.c.expect || {}).length ? `<div class="hint">Esperado: ${esc(P.expectText(r.c.expect).join(' · '))}</div>` : ''}
          ${r.clsFails.map((t) => `<div class="why">✗ ${esc(t)}</div>`).join('')}
          ${r.d && !r.d.empty ? `<details><summary>Ver detalle</summary>${P.classifyCard(r.d, r.fu)}</details>` : ''}</td>
      </tr>`;
    }).join('');
  }

  function copy() {
    const flowOk = results.filter((r) => !r.flowFails.length).length;
    const lines = [`Agente usuario NPS · ${new Date().toLocaleString('es-AR')} · ${results.length} respuestas · flujo ${flowOk}/${results.length} OK${(() => { const v = (x) => results.filter((r) => r.verdict === x).length; const y = v('coincide'), n = v('no coincide'), z = v('sin motivo'); return y + n + z ? ` · coincide con el cliente ${y}/${y + n} (${z} sin motivo aparte)` : ''; })()}${pauses ? ` · se pausó ${pauses} ${pauses === 1 ? 'vez' : 'veces'} por pestaña oculta` : ''}`];
    for (const r of results) {
      const bad = r.flowFails.length || r.clsFails.length || r.verdict === 'no coincide';
      if (!bad) continue;
      lines.push(`✗ [${r.persona}] ${r.c.brand} ${r.c.score} · ${r.c.tag}: "${(r.c.text || '').slice(0, 140)}"`);
      lines.push('    obtuvo: ' + gotLine(r) + (r.c.declared ? ` · cliente marcó: ${declaredText(r.c.declared)}` : ''));
      [...r.flowFails.map((t) => 'flujo: ' + t), ...r.clsFails.map((t) => 'clasificación: ' + t)].forEach((t) => lines.push('    ✗ ' + t));
    }
    // Real comments the classifier left without a topic although the customer declared one. Not a failure by themselves (a vague
    // comment should get no topic), but they count against the agreement figure, so they are listed apart to be reviewed.
    const none = results.filter((r) => r.verdict === 'sin motivo' && !r.flowFails.length && !r.clsFails.length);
    if (none.length) {
      lines.push('', `— Sin motivo (${none.length}): el clasificador no infirió tema y el cliente sí marcó uno —`);
      for (const r of none) {
        lines.push(`· ${r.c.brand} ${r.c.score} · ${r.c.tag}: "${(r.c.text || '').slice(0, 140)}"`);
        lines.push(`    conf. ${Math.round(r.d.confidence * 100)}% · cliente marcó: ${declaredText(r.c.declared)}`);
      }
    }
    navigator.clipboard.writeText(lines.join('\n')).then(() => { $('agent-copy').textContent = 'Copiado ✓'; setTimeout(() => { $('agent-copy').textContent = 'Copiar resultados'; }, 1500); });
  }

  $('agent-open').addEventListener('click', () => { $('agent').hidden = false; });
  $('agent-close').addEventListener('click', () => { $('agent').hidden = true; });
  $('agent-run').addEventListener('click', run);
  $('agent-stop').addEventListener('click', () => { stop = true; visibleWaiters.splice(0).forEach((r) => r()); });
  $('agent-copy').addEventListener('click', copy);
  document.querySelectorAll('input[name=agent-filter]').forEach((r) => r.addEventListener('change', render));
})();
