(() => {
  'use strict';
  const q = new URLSearchParams(location.search);
  // Values that Userpilot fills in. An unresolved placeholder such as "{email}" arrives literally: treat it as empty.
  const param = (k, max) => { const v = (q.get(k) || '').trim().slice(0, max); return v.startsWith('{') ? '' : v; };
  // Brand: ?brand=fudo or ?brand=deli wins. Otherwise (missing or "auto") it comes from the page the survey is embedded in:
  // Deli runs on app.deli.com.br, Fudo on app-v2.fu.do. ancestorOrigins lists every page above this frame (Chrome, Safari);
  // the referrer is the fallback (Firefox). Anything unknown is Fudo.
  const brandFromHost = () => {
    const hosts = [...(location.ancestorOrigins || [])];
    try { if (document.referrer) hosts.push(new URL(document.referrer).origin); } catch { /* no usable referrer */ }
    return hosts.some((h) => /(^|\.|\/\/)deli\.com\.br(:\d+)?$/i.test(h)) ? 'deli' : 'fudo';
  };
  const asked = (q.get('brand') || '').trim().toLowerCase();
  const state = {
    rid: (crypto.randomUUID && crypto.randomUUID()) || 'r-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10),
    brand: asked === 'deli' || asked === 'fudo' ? asked : brandFromHost(),
    account_id: param('account_id', 64), email: param('email', 120), rol: param('rol', 40), country: param('country', 2),
    score: null, scoreSent: null, comment: '', draft: '', cfg: null, preview: '', previews: 0,
  };
  const app = document.getElementById('app');

  // ---- preview mode (only inside public/preview.html) ----
  // ?sandbox=1 makes the server skip the sheet and answer with debug info, which is passed on to the preview panel.
  // acct=base looks the account_id up in the real base; acct=none = unknown account; otherwise the account is simulated from fp/td/da/plan/modules.
  const SANDBOX = q.get('sandbox') === '1' && window.parent !== window;
  const tri = (v) => (v === 'si' ? true : v === 'no' ? false : null);
  const sandbox = !SANDBOX ? {} : {
    sandbox: true, preview_key: q.get('key') || '',
    sandbox_account: q.get('acct') === 'base' ? 'base' : q.get('acct') === 'none' ? null
      : { fp: tri(q.get('fp')), td: tri(q.get('td')), da: tri(q.get('da')), plan: q.get('plan') || '', modules: q.get('modules') || '', country: state.country },
  };
  const tell = (msg) => { if (SANDBOX) window.parent.postMessage({ type: 'nps-debug', ...msg }, location.origin); };
  if (SANDBOX) window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent || !e.data || e.data.type !== 'nps-fill') return;
    const ta = document.getElementById('ctext');
    if (!ta) return tell({ kind: 'note', text: 'Para cargar un caso de prueba, primero elige un puntaje (paso 2).' });
    ta.value = String(e.data.comment || '');
    ta.dispatchEvent(new Event('input'));
    ta.focus();
  });

  const TEXT = {
    es: {
      step: (n) => `Paso ${n} de 3`,
      intro: (b) => `Teniendo en cuenta tu experiencia administrando tu negocio gastronómico con <b>${b}</b>`,
      q: (b) => `¿Cuán probable es que recomiendes ${b} a un colega u otro negocio gastronómico?`,
      scoreLabel: 'Puntaje de 0 a 10', low: 'Nada probable', high: 'Muy probable', next: 'Siguiente',
      cTitle: 'Cuéntanos más, por favor', back: 'Volver',
      cPhP: (b) => `¿Qué es lo que más valoras de ${b}?`, cPhN: '¿Qué podríamos mejorar?',
      meter: ['Escribe tu comentario', 'Cuéntanos un poco más', 'Bien: suma algún detalle más', 'Excelente: gracias por el detalle'],
      words: (n) => (n === 1 ? '1 palabra' : `${n} palabras`), send: 'Enviar', skip: 'Omitir',
      loading: 'Un momento…',
      // One topic -> pick the main aspect (the customer's bottleneck). Several topics -> a mixed list where more than one can be picked.
      fqP: (l) => `Sobre <b>${l}</b>, ¿qué es lo que más valoras?`, fqN: (l) => `Sobre <b>${l}</b>, ¿qué es lo principal a mejorar?`,
      fqPm: () => `¿Qué es lo que más valoras?<small>Elige una o más opciones.</small>`, fqNm: () => `¿Qué deberíamos mejorar?<small>Elige una o más opciones.</small>`,
      and: 'y',
      other: 'Otro aspecto:', otherPh: 'Cuéntanos cuál', cont: 'Continuar',
      // A function the system does not have: one open question instead of options.
      fqLead: 'Para entenderte mejor:', fqF: (b) => `¿Qué te gustaría que <b>${b}</b> tenga, y cómo te lo imaginas?`, ideaPh: 'Cuéntanos tu idea',
      tyP: '¡Gracias por recomendarnos!', tyPtxt: (b) => `Saber que ${b} te está funcionando bien es lo que más nos motiva a seguir mejorando. ¿Nos ayudas con una reseña? Te toma un minuto y ayuda a que más restaurantes nos conozcan.`,
      review: (l) => `Dejar reseña en ${l}`,
      tyN: '¡Gracias por tu respuesta!', tyNtxt: (b) => `Tu feedback nos ayuda a seguir mejorando ${b}.`,
      tyD: '¡Gracias por tu respuesta!', tyDtxt: 'Lamentamos que tu experiencia no sea la mejor. Tu respuesta nos ayuda a detectar oportunidades de mejora y seguir trabajando para darte un mejor servicio.',
    },
    pt: {
      step: (n) => `Passo ${n} de 3`,
      intro: (b) => `Considerando sua experiência na gestão do seu negócio gastronômico no <b>${b}</b>`,
      q: (b) => `Qual é a probabilidade de você recomendar o ${b} a outro restaurante?`,
      scoreLabel: 'Nota de 0 a 10', low: 'Nada provável', high: 'Muito provável', next: 'Próximo',
      cTitle: 'Conte-nos mais, por favor', back: 'Voltar',
      cPhP: (b) => `O que você mais valoriza no ${b}?`, cPhN: 'O que poderíamos melhorar?',
      meter: ['Escreva seu comentário', 'Conte um pouco mais', 'Bom: acrescente algum detalhe', 'Excelente: obrigado pelo detalhe'],
      words: (n) => (n === 1 ? '1 palavra' : `${n} palavras`), send: 'Enviar', skip: 'Pular',
      loading: 'Só um instante…',
      fqP: (l) => `Sobre <b>${l}</b>, o que você mais valoriza?`, fqN: (l) => `Sobre <b>${l}</b>, o que é o principal a melhorar?`,
      fqPm: () => `O que você mais valoriza?<small>Escolha uma ou mais opções.</small>`, fqNm: () => `O que deveríamos melhorar?<small>Escolha uma ou mais opções.</small>`,
      and: 'e',
      other: 'Outro aspecto:', otherPh: 'Conte-nos qual', cont: 'Continuar',
      fqLead: 'Para entender melhor:', fqF: (b) => `O que você gostaria que o <b>${b}</b> tivesse, e como imagina isso?`, ideaPh: 'Conte-nos sua ideia',
      tyP: 'Muito obrigado 🙏', tyPtxt: (b) => `Saber que o ${b} está funcionando bem para você é o que mais nos motiva a continuar melhorando. Pode nos ajudar com uma avaliação? Leva só um minuto e ajuda mais restaurantes a nos conhecerem.`,
      review: (l) => `Deixar avaliação no ${l}`,
      tyN: 'Muito obrigado 🙏', tyNtxt: (b) => `Suas respostas nos ajudam a continuar melhorando o ${b} para seu negócio e sua equipe.`,
      tyD: 'Muito obrigado 🙏', tyDtxt: 'Obrigado pelas suas respostas, isso nos ajuda a identificar oportunidades de melhoria. Lamentamos que a sua experiência não tenha sido ideal e vamos trabalhar para corrigir isso.',
    },
  };
  let T = TEXT.es;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bold = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); // **x** marks emphasis in the option labels
  const progress = (n) => `<div class="progress" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
  const header = (n) => progress(n) + `<div class="steptxt">${T.step(n)}</div>`;
  const show = (html) => { app.innerHTML = `<section class="step">${html}</section>`; report(); };

  // ---- talking to the server ----
  const ident = () => ({ response_id: state.rid, brand: state.brand, account_id: state.account_id, email: state.email, rol: state.rol, country: state.country, score: state.score });
  const post = (path, body, signal) => {
    const payload = { ...ident(), ...sandbox, ...body };
    const p = fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), keepalive: true, signal });
    if (SANDBOX) {
      const { preview_key, ...shown } = payload; // never echo the key into the log
      p.then((r) => r.clone().json().catch(() => ({})).then((j) => tell({ kind: 'call', path, request: shown, status: r.status, response: j })))
        .catch((err) => tell({ kind: 'call', path, request: shown, status: 0, response: { error: String(err) } }));
    }
    return p;
  };

  // ---- height for the Userpilot iframe ----
  function report() {
    if (window.parent === window) return;
    const h = Math.ceil(document.body.getBoundingClientRect().height);
    window.parent.postMessage({ type: 'nps-height', height: h }, '*');
  }
  new ResizeObserver(report).observe(document.body);

  // ---- step 1: score ----
  function renderScore() {
    tell({ kind: 'screen', text: 'Paso 1 · Puntaje' });
    const b = state.cfg.name;
    show(header(1) + `<p class="sub">${T.intro(esc(b))}</p><h2 class="line" style="margin-top:6px">${esc(T.q(b))}</h2>
      <div class="pills" role="radiogroup" aria-label="${esc(T.scoreLabel)}">${Array.from({ length: 11 }, (_, i) =>
        `<label class="pill"><input type="radio" name="score" value="${i}"${state.score === i ? ' checked' : ''}><span>${i}</span></label>`).join('')}</div>
      <div class="scale"><span>${esc(T.low)}</span><span>${esc(T.high)}</span></div>`);
    // Picking a score moves straight to the next step (a short pause lets the customer see which one was picked).
    // "click" rather than "change": coming back from the comment, tapping the score that is already marked must also move on.
    let picked = false;
    app.querySelectorAll('input[name=score]').forEach((r) => r.addEventListener('click', () => {
      if (picked) return;
      picked = true;
      state.score = Number(r.value);
      if (state.score !== state.scoreSent) { state.scoreSent = state.score; state.lastFollowup = null; post('event', { step: 'score' }).catch(() => {}); } // a changed score is logged again; the sheet keeps the latest
      setTimeout(renderComment, 350);
    }));
  }

  // ---- step 2: comment with the quality meter ----
  const level = (txt) => {
    const words = txt.trim().split(/\s+/).filter(Boolean).length;
    const sentences = (txt.match(/[.!?](\s|$)/g) || []).length;
    if (!words) return { lv: 0, words };
    if (sentences >= 3 && words >= 40) return { lv: 3, words };
    if (words >= 20) return { lv: 2, words };
    return { lv: 1, words };
  };

  function renderComment() {
    const promoter = state.score >= 9;
    tell({ kind: 'screen', text: `Paso 2 · Comentario (puntaje ${state.score}, ${promoter ? 'promotor' : state.score >= 7 ? 'neutro' : 'detractor'})` });
    show(header(2) + `<h2 class="line">${esc(T.cTitle)}</h2>
      <div class="cbox" id="cbox"><textarea id="ctext" maxlength="2000" aria-label="${esc(T.cTitle)}" placeholder="${esc(promoter ? T.cPhP(state.cfg.name) : T.cPhN)}">${esc(state.draft)}</textarea></div>
      <div class="meter" id="meter" aria-hidden="true"><i><b></b></i><i><b></b></i><i><b></b></i></div>
      <div class="mrow" id="mrow"><span class="dot"></span><span class="mlabel" id="mlabel">${esc(T.meter[0])}</span><span class="count" id="count"></span></div>
      <div class="actions"><button class="btn ghost" id="send">${esc(T.skip)}</button><button class="link" id="back">← ${esc(T.back)}</button></div>`);
    const ta = document.getElementById('ctext'), send = document.getElementById('send');
    const bars = [...document.querySelectorAll('#meter b')];
    const paint = () => {
      const { lv, words } = level(ta.value);
      document.getElementById('cbox').className = 'cbox' + (lv ? ' lv' + lv : '');
      document.getElementById('meter').className = 'meter' + (lv ? ' lv' + lv : '');
      document.getElementById('mrow').className = 'mrow' + (lv ? ' lv' + lv : '');
      bars.forEach((b, i) => { b.style.transform = 'scaleX(' + (i < lv ? 1 : 0) + ')'; });
      document.getElementById('mlabel').textContent = T.meter[lv];
      document.getElementById('count').textContent = words ? T.words(words) : '';
      send.textContent = words ? T.send : T.skip;
      send.className = 'btn' + (words ? '' : ' ghost');
    };
    // Once the customer pauses, the comment is classified in the background (nothing is recorded), so the follow-up is ready when they send.
    // A few tries per visit at most, and only for a comment with some substance.
    let timer = null;
    const prefetch = () => {
      const c = ta.value.trim();
      if (c === state.preview || c.split(/\s+/).length < 3 || state.previews >= 3) return;
      state.preview = c; state.previews++;
      post('classify', { comment: c, preview: true }).catch(() => {});
    };
    ta.addEventListener('input', () => { state.draft = ta.value; paint(); clearTimeout(timer); timer = setTimeout(prefetch, 1200); });
    paint(); // shows the meter for a draft that was typed before going back
    ta.focus({ preventScroll: true });
    send.addEventListener('click', () => { clearTimeout(timer); submitComment(ta.value.trim()); });
    document.getElementById('back').addEventListener('click', () => { clearTimeout(timer); renderScore(); }); // the comment typed so far is kept

  }

  // ---- between steps 2 and 3: infer the topic ----
  async function submitComment(comment) {
    state.comment = comment;
    // Back from the follow-up and sent again unchanged: same follow-up, nothing recorded twice.
    if (comment && state.lastFollowup && state.lastFollowup.comment === comment) return renderFollowup(state.lastFollowup.f);
    if (!comment) { post('classify', { comment: '' }).catch(() => {}); return renderThanks(); }
    show(header(2) + `<div class="loading"><span class="spin" aria-hidden="true"></span><span>${esc(T.loading)}</span></div>`);
    let followup = null;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 12000);
      const res = await post('classify', { comment }, ctl.signal);
      clearTimeout(timer);
      if (res.ok) followup = (await res.json()).followup;
    } catch { /* the customer simply does not see the extra step */ }
    if (!followup) return renderThanks();
    state.lastFollowup = { comment, f: followup };
    renderFollowup(followup);
  }

  // Options are shown in a different random order every time, so the position of an option never nudges the answer.
  const shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  // ---- step 3 (only when it applies): ONE follow-up, always about sub-aspects of the inferred topic(s) ----
  function renderFollowup(f) {
    if (f.kind === 'feature') return renderIdea(f.topics[0]);
    renderSubs(f.tone, f.topics.map((t) => ({ motivo_id: t.motivo_id, label: t.motivo_label, options: t.options })), f.topics.map((t) => t.motivo_id).join('|')); }

  // One topic: the customer picks the MAIN aspect (one answer). Options of several topics: one mixed list where more than one can be ticked.
  // `allIds` is every topic the customer is being asked about.
  function renderSubs(tone, topics, allIds) {
    const promoter = tone === 'promoter', multi = topics.length > 1;
    const labels = topics.map((t) => t.label);
    const joined = labels.length > 1 ? labels.slice(0, -1).join(', ') + ` ${T.and} ` + labels[labels.length - 1] : labels[0];
    const title = (promoter ? (multi ? T.fqPm : T.fqP) : (multi ? T.fqNm : T.fqN))(esc(joined));
    const type = multi ? 'checkbox' : 'radio';
    tell({ kind: 'screen', text: `Paso 3 · Repregunta: ${multi ? 'varios motivos, elección múltiple' : 'un motivo, elección única'} (${labels.join(', ')})` });
    // The server already limited the list (all options of one topic, or the 5 most likely across several). Shown in random order; "Otro aspecto" always last.
    const opts = shuffle(topics.flatMap((t) => t.options.map((o) => ({ ...o, motivo_id: t.motivo_id }))));
    show(header(3) + `<p class="lead">${T.fqLead}</p><h2 class="line">${title}</h2>
      <div class="opts"${multi ? '' : ' role="radiogroup"'}>${opts.map((o) => `<label class="opt"><input type="${type}" name="sub" value="${esc(o.id)}" data-m="${esc(o.motivo_id)}"><span>${bold(o.label)}</span></label>`).join('')}
        <label class="opt"><input type="${type}" name="sub" value="otro" data-m="${esc(topics[0].motivo_id)}"><span>${esc(T.other)}</span></label>
        <textarea class="other-text" id="other" maxlength="500" placeholder="${esc(T.otherPh)}" aria-label="${esc(T.other)}"></textarea></div>
      <div class="actions"><button class="btn" id="go" disabled>${esc(T.cont)}</button><button class="link" id="back">← ${esc(T.back)}</button></div>`);
    document.getElementById('back').addEventListener('click', () => renderComment()); // the comment is kept; changing it classifies it again
    const go = document.getElementById('go'), other = document.getElementById('other');
    const chosen = () => [...app.querySelectorAll('input[name=sub]:checked')];
    // "Otro aspecto" is also the way out when none of the options fit: it needs the customer to say what it is about.
    const ready = () => { const c = chosen(); go.disabled = !c.length || (c.some((r) => r.value === 'otro') && !other.value.trim()); };
    app.querySelectorAll('input[name=sub]').forEach((r) => r.addEventListener('change', () => {
      ready();
      if (r.value === 'otro' && r.checked) other.focus();
    }));
    other.addEventListener('input', ready);
    go.addEventListener('click', () => {
      const selections = chosen().map((r) => ({ motivo_id: r.dataset.m, submotivo_id: r.value }));
      const hasOther = selections.some((s) => s.submotivo_id === 'otro');
      post('event', { step: 'followup', motivo_id: allIds, confirmed: true, selections, other_text: hasOther ? other.value : '' }).catch(() => {});
      renderThanks();
    });
  }

  // A function the customer misses: what they need and how they imagine it (like the old "sugerencias" field).
  function renderIdea(topic) {
    tell({ kind: 'screen', text: `Paso 3 · Repregunta abierta: función que falta (${topic.motivo_label})` });
    show(header(3) + `<h2 class="line">${T.fqF(esc(state.cfg.name))}</h2>
      <div class="opts"><textarea class="other-text idea" id="other" maxlength="500" placeholder="${esc(T.ideaPh)}" aria-label="${esc(T.ideaPh)}"></textarea></div>
      <div class="actions"><button class="btn" id="go" disabled>${esc(T.cont)}</button><button class="link" id="back">← ${esc(T.back)}</button></div>`);
    document.getElementById('back').addEventListener('click', () => renderComment());
    const go = document.getElementById('go'), box = document.getElementById('other');
    box.focus();
    box.addEventListener('input', () => { go.disabled = !box.value.trim(); });
    go.addEventListener('click', () => {
      post('event', { step: 'followup', motivo_id: topic.motivo_id, confirmed: true, selections: [{ motivo_id: topic.motivo_id, submotivo_id: 'idea' }], other_text: box.value }).catch(() => {});
      renderThanks();
    });
  }

  // ---- closing ----
  const STAR = '<svg viewBox="-22 -22 44 44"><path d="M0 -20 L5.9 -8.1 L19 -6.2 L9.5 3.1 L11.8 16.2 L0 10 L-11.8 16.2 L-9.5 3.1 L-19 -6.2 L-5.9 -8.1 Z"/></svg>';
  function renderThanks() {
    const b = state.cfg.name, reviews = state.cfg.reviews || [];
    const promoter = state.score >= 9;
    const title = promoter ? T.tyP : state.score >= 7 ? T.tyN : T.tyD;
    const text = promoter ? (reviews.length ? T.tyPtxt(b) : T.tyNtxt(b)) : state.score >= 7 ? T.tyNtxt(b) : T.tyDtxt;
    // A promoter is sent to ONE review site, chosen at random when the brand lists several (today Fudo = G2, Deli = Google); never both, never a choice.
    const forced = SANDBOX && reviews.find((r) => r.id === q.get('review')); // preview can pin the site to check each link
    const review = promoter && reviews.length ? forced || reviews[Math.floor(Math.random() * reviews.length)] : null;
    tell({ kind: 'screen', text: 'Gracias · ' + (review ? 'pedido de reseña en ' + review.label : promoter ? 'promotor sin sitio de reseña' : 'sin pedido de reseña') });
    if (review) post('event', { step: 'review_shown', review_target: review.id }).catch(() => {});
    const card = review
      ? `<div class="card"><div class="stars" aria-hidden="true">${STAR.repeat(5)}</div><p class="sub" style="font-weight:700">${esc(T.tyPtxt(b))}</p>
         <div class="rbtns"><a class="btn" href="${esc(review.url)}" target="_blank" rel="noopener" data-target="${esc(review.id)}">${esc(T.review(review.label))}</a></div></div>`
      : '';
    show(progress(3) + `<svg class="check" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="48"/><path d="M27 50 L42 64 L70 34" pathLength="1"/></svg>
      <h2 class="line">${esc(title)}</h2>${card ? '' : `<p class="sub" style="margin-top:8px">${esc(text)}</p>`}${card}`);
    app.querySelectorAll('a[data-target]').forEach((a) => a.addEventListener('click', () => post('event', { step: 'review_click', review_target: a.dataset.target }).catch(() => {})));
  }

  // ---- start ----
  (async () => {
    try {
      const res = await fetch('/api/config?brand=' + state.brand);
      state.cfg = await res.json();
      if (!res.ok) throw new Error('config');
    } catch { state.cfg = { name: state.brand === 'deli' ? 'Deli' : 'Fudo', lang: state.brand === 'deli' ? 'pt' : 'es', reviews: [] }; }
    if (!state.country && state.cfg.country) state.country = state.cfg.country;
    T = TEXT[state.cfg.lang] || TEXT.es;
    document.documentElement.lang = state.cfg.lang === 'pt' ? 'pt-BR' : 'es';
    fetch('/api/classify').catch(() => {}); // wakes the classifier function while the customer picks a score, so the comment step does not pay a cold start
    renderScore();
  })();
})();
