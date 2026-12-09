// Builds lib/taxonomy.json from the Tally NPS forms (public page data).
// Usage: TALLY_DIR=<folder with VLg1KJ.json, jaNEya.json, RGpr0d.json, rj7plX.json, aQVrRv.json> node scripts/build-taxonomy.js
const fs = require('fs');
const path = require('path');
const DIR = process.env.TALLY_DIR;
if (!DIR) throw new Error('Set TALLY_DIR to the folder with the extracted Tally JSON files');

const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// ALL-CAPS emphasis words in the Tally options become **bold** lower-case runs.
function emphasise(text) {
  const words = text.split(' ');
  const isCaps = (w) => /^[A-ZÁÉÍÓÚÑÜÀÃÕÂÊÔÇ0-9/(),.'"-]+$/.test(w) && (w.match(/[A-ZÁÉÍÓÚÑÜÀÃÕÂÊÔÇ]/g) || []).length >= 2;
  const isGlue = (w) => /^(Y|E|O|U|A|DE|DEL|LA|EL|LOS|LAS|AL|EN|CON|E\/O|Y\/O|Y\/U|E\/U)$/.test(w);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    if (isCaps(words[i]) && !isGlue(words[i])) {
      let j = i;
      while (j + 1 < words.length && (isCaps(words[j + 1]) || (isGlue(words[j + 1]) && j + 2 < words.length && isCaps(words[j + 2])))) j++;
      let run = words.slice(i, j + 1).join(' ').toLowerCase();
      if (out.length === 0) run = run.charAt(0).toUpperCase() + run.slice(1); // sentence start keeps its capital
      out.push('**' + run + '**');
      i = j;
    } else out.push(words[i]);
  }
  return out.join(' ');
}

function pages(file) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, file + '.json'), 'utf8')).props.pageProps;
  const res = {};
  let cur = null;
  for (const b of d.blocks) {
    if (b.type === 'PAGE_BREAK') { cur = (b.payload && b.payload.name) || null; if (cur) res[cur] = res[cur] || []; continue; }
    if (b.type === 'MULTIPLE_CHOICE_OPTION' && cur) {
      const t = strip(b.payload && b.payload.text);
      if (t && !/^(otro motivo|outro motivo)$/i.test(t)) res[cur].push(emphasise(t));
    }
  }
  return res;
}
const opts = (list) => list.map((label) => ({ id: slug(label.replace(/\*\*/g, '')), label }));

const SAAS = pages('VLg1KJ'), PAGOS = pages('jaNEya'), TD = pages('RGpr0d'), DA = pages('rj7plX'), DELI = pages('aQVrRv');
const get = (src, re) => { const k = Object.keys(src).find((n) => re.test(n)); if (!k) throw new Error('page not found: ' + re); return opts(src[k]); };

// ---- Fudo (es): one survey about Fudo; reuse the per-product structures as follow-ups ----
const fudo = [
  { id: 'atencion', label: 'la atención al cliente de Fudo', kw: ['soporte', 'atención', 'atencion', 'asesor', 'ejecutivo', 'chat', 'asistente virtual', 'centro de ayuda', 'espera', 'respond'],
    promoter: get(SAAS, /^Submotivo promotor de atención/), detractor: get(SAAS, /^Submotivo detractor de atención/) },
  { id: 'salon', label: 'la operación del salón y los comensales', kw: ['mesa', 'salón', 'salon', 'comanda', 'pedidos', 'mostrador', 'app móvil', 'mozo'],
    promoter: get(SAAS, /^Submotivo promotor de salon/), detractor: get(SAAS, /^Submotivo detractor de salon/) },
  { id: 'costo', label: 'el costo del plan y los módulos de Fudo', kw: ['precio', 'costo', 'caro', 'plan', 'descuento', 'cobran', 'barato'],
    promoter: get(SAAS, /^Submotivo promotor de costo/), detractor: get(SAAS, /^Submotivo detractor de costo/) },
  { id: 'gestion', label: 'la gestión de mi negocio', kw: ['reporte', 'stock', 'gastos', 'proveedor', 'inventario', 'usuarios', 'permisos', 'gestión', 'gestion'],
    promoter: get(SAAS, /^Submotivo promotor de negocio/), detractor: get(SAAS, /^Submotivo detractor de negocio/) },
  { id: 'rendimiento', label: 'el rendimiento y la seguridad del sistema', kw: ['lento', 'trab', 'caída', 'caida', 'error', 'impresora', 'sincroniza', 'seguridad', 'rápido', 'rapido', 'estable'],
    promoter: get(SAAS, /^Submotivo promotor de performance/), detractor: get(SAAS, /^Submotivo detractor de performance/) },
  { id: 'pagos_comisiones', label: 'las comisiones por cobros de la terminal de cobros', kw: ['comisión', 'comision', 'comisiones', 'tasa', 'débito', 'debito', 'crédito', 'credito'],
    promoter: { 'CL,MX': get(PAGOS, /^Submotivo promotor de costo MX/), AR: get(PAGOS, /^Submotivo promotor de costo AR/) },
    detractor: { 'CL,MX': get(PAGOS, /^Submotivo detractor de costo CH/), AR: get(PAGOS, /^Submotivo detractor de costo AR/) } },
  { id: 'pagos_depositos', label: 'el depósito de mis ventas con Fudo Pagos', kw: ['depósito', 'deposito', 'acreditan', 'acreditación', 'acreditacion'],
    promoter: get(PAGOS, /^Submotivo promotor de depositos/), detractor: get(PAGOS, /^Submotivo detractor de dep/) },
  { id: 'pagos_dispositivo', label: 'el dispositivo y el flujo de cobro de Fudo Pagos', kw: ['terminal', 'dispositivo', 'posnet', 'batería', 'bateria', 'cobro', 'pantalla'],
    promoter: get(PAGOS, /^Submotivo promotor de dispositivo/), detractor: get(PAGOS, /^Submotivo detractor de dispositivo/) },
  { id: 'pagos_integracion', label: 'la integración de Fudo Pagos con mi sistema Fudo', kw: ['integración', 'integracion', 'conciliación', 'conciliacion', 'cierre de caja'],
    promoter: get(PAGOS, /^Submotivo promotor de integraci/), detractor: get(PAGOS, /^Submotivo detractor de integraci/) },
  { id: 'td_costo', label: 'las comisiones y costos de los pedidos de mi tienda online', kw: ['comisión por pedido', 'tu delivery', 'tasa de servicio'],
    promoter: { 'AR,CL': get(TD, /^Submotivo promotor de costo AR/), CO: get(TD, /^Submotivo promotor de costo CO/) },
    detractor: { 'AR,CL': get(TD, /^Submotivo detractor de costo AR/), CO: get(TD, /^Submotivo detractor de costo CO/) } },
  { id: 'td_tienda', label: 'la configuración de mi tienda online', kw: ['tienda online', 'tienda', 'zonas de envío', 'horarios'],
    promoter: get(TD, /^Submotivo promotor de tienda/), detractor: get(TD, /^Submotivo detractor de tienda/) },
  { id: 'td_integracion', label: 'la integración de Tu Delivery con mi sistema Fudo', kw: ['menú de la tienda', 'menu de la tienda'],
    promoter: get(TD, /^Submotivo promotor de integracion/), detractor: get(TD, /^Submotivo detractor de integracion/) },
  { id: 'td_logistica', label: 'el servicio logístico integrado', kw: ['repartidor', 'logístic', 'logistic', 'entrega', 'envío', 'envio', 'cadete'],
    promoter: get(TD, /^Submotivo promotor de servicio log/), detractor: get(TD, /^Submotivo detractor de servicios log/) },
  { id: 'td_marketing', label: 'las herramientas de marketing', kw: ['marketing', 'campaña', 'campana', 'cupones', 'whatsapp', 'meta', 'pixel'],
    promoter: get(TD, /^Submotivo promotor de herramientas/), detractor: get(TD, /^Submotivo detractor de herramientas/) },
  { id: 'td_agente', label: 'el agente de ventas con IA', kw: ['agente', 'ia ', ' ia', 'inteligencia artificial', 'bot'],
    promoter: get(TD, /^Submotivo promotor de agente/), detractor: get(TD, /^Submotivo detractor de agente/) },
  { id: 'da_configuracion', label: 'la configuración de la integración con apps de delivery', kw: ['pedidosya', 'rappi', 'ifood', 'uber eats', 'apps de delivery'],
    promoter: get(DA, /^Submotivo promotor de configuraci/), detractor: get(DA, /^Submotivo detractor de configuraci/) },
  { id: 'da_pedidos', label: 'la recepción y gestión de pedidos de las apps', kw: ['pedidos de las apps', 'no ingresan', 'se duplican'],
    promoter: get(DA, /^Submotivo promotor de recepci/), detractor: get(DA, /^Submotivo detractor de recepci/) },
  { id: 'da_montos', label: 'los montos, pagos y reportes de los pedidos de apps', kw: ['no coinciden', 'monto', 'liquidación', 'liquidacion'],
    promoter: get(DA, /^Submotivo promotor de montos/), detractor: get(DA, /^Submotivo detractor de montos/) },
  { id: 'da_costo', label: 'el costo del módulo para recibir pedidos de apps de delivery', kw: ['delivery apps'], promoter: [], detractor: [] },
];

// ---- Deli (pt-BR): same list for every score ----
const deliList = (re) => get(DELI, re);
const deli = [
  { id: 'atendimento', label: 'o atendimento ao cliente', kw: ['suporte', 'atendimento', 'gerente', 'chat', 'espera', 'central de ajuda', 'resposta'], all: deliList(/^Submotivo de atenci/) },
  { id: 'custo', label: 'o custo do sistema', kw: ['preço', 'preco', 'custo', 'caro', 'plano', 'mensalidade', 'barato'], all: deliList(/^Submotivo de costo/) },
  { id: 'salao', label: 'as ferramentas para atender no salão', kw: ['mesa', 'salão', 'salao', 'comanda', 'balcão', 'balcao', 'maquininha', 'nfce', 'nota fiscal'], all: deliList(/^Submotivo de salon/) },
  { id: 'gestao', label: 'a gestão do negócio', kw: ['relatório', 'relatorio', 'estoque', 'despesas', 'fornecedor', 'dre', 'permiss', 'gestão', 'gestao'], all: deliList(/^Submotivo de negocio/) },
  { id: 'desempenho', label: 'o desempenho e a segurança do sistema', kw: ['lento', 'trava', 'queda', 'erro', 'impressora', 'sincroniz', 'segurança', 'seguranca', 'rápido', 'rapido', 'estável', 'estavel'], all: deliList(/^Submotivo de desempenho/) },
  { id: 'delivery', label: 'o delivery', kw: ['delivery', 'ifood', '99food', 'keeta', 'cardápio digital', 'cardapio digital', 'pedidos online'], all: deliList(/^Submotivo de delivery/) },
];

const out = {
  fudo: { lang: 'es', motivos: fudo.map(({ kw, ...m }) => m) },
  deli: { lang: 'pt', motivos: deli.map(({ kw, all, ...m }) => ({ ...m, promoter: all, detractor: all })) },
  _keywords: { fudo: Object.fromEntries(fudo.map((m) => [m.id, m.kw])), deli: Object.fromEntries(deli.map((m) => [m.id, m.kw])) },
};
fs.writeFileSync(path.join(__dirname, '..', 'lib', 'taxonomy.json'), JSON.stringify(out, null, 1), 'utf8');
const count = (m) => (Array.isArray(m.promoter) ? m.promoter.length : Object.values(m.promoter).map((a) => a.length).join('/'));
console.log('fudo motivos:', out.fudo.motivos.length, '| deli motivos:', out.deli.motivos.length);
for (const b of ['fudo', 'deli']) for (const m of out[b].motivos) console.log(' ', b, m.id, 'promoter opts:', count(m), '| detractor opts:', Array.isArray(m.detractor) ? m.detractor.length : Object.values(m.detractor).map((a) => a.length).join('/'));
