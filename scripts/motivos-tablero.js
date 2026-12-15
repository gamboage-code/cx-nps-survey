// Prints the "Motivos" lookup tab of the sheet (tab-separated, ready to paste): each topic of the taxonomy with the product and the
// motive of the NPS dashboard (NPS · Fudo/Deli) it counts as, so the new survey's answers can be cut like the earlier waves.
// Usage: node scripts/motivos-tablero.js > motivos.tsv
const taxonomy = require('../lib/taxonomy.json');

// Dashboard lists (cx-datos-fudo, references/nps.md §3). Deli has no Fudo Pagos and, as in 26Q3, its delivery topics are the
// SaaS Deli motive "Delivery". DA's "Recepción de pedidos" and "Gestión de pedidos en curso" are one topic in this survey.
const MAP = {
  fudo: {
    atencion: ['SaaS', 'Atención al cliente'], salon: ['SaaS', 'Salón y comensales'], costo: ['SaaS', 'Costo'],
    gestion: ['SaaS', 'Gestión del negocio'], rendimiento: ['SaaS', 'Rendimiento y seguridad'],
    pagos_comisiones: ['FP', 'Comisiones'], pagos_depositos: ['FP', 'Depósitos'], pagos_dispositivo: ['FP', 'Dispositivo/Cobros'],
    pagos_integracion: ['FP', 'Ecosistema'],
    td_costo: ['TD', 'Costo'], td_tienda: ['TD', 'Configuración'], td_integracion: ['TD', 'Ecosistema'], td_logistica: ['TD', 'Logística'],
    td_marketing: ['TD', 'Marketing'], td_agente: ['TD', 'Agente de ventas IA'],
    da_configuracion: ['DA', 'Tienda e integración'], da_pedidos: ['DA', 'Recepción y gestión de pedidos'],
    da_montos: ['DA', 'Montos, pagos y reportes'], da_costo: ['DA', 'Costo'],
  },
  deli: {
    atendimento: ['SaaS', 'Atención al cliente'], custo: ['SaaS', 'Costo'], salao: ['SaaS', 'Salón y comensales'],
    gestao: ['SaaS', 'Gestión del negocio'], desempenho: ['SaaS', 'Rendimiento y seguridad'],
  },
};

const rows = [['clave', 'marca', 'tema_id', 'producto', 'motivo_tablero', 'tema']];
for (const brand of ['fudo', 'deli']) {
  for (const m of taxonomy[brand].motivos) {
    const [prod, motivo] = MAP[brand][m.id] || (brand === 'deli' && /^(da|td)_/.test(m.id) ? ['SaaS', 'Delivery'] : []);
    if (!prod) throw new Error('topic without a dashboard motive: ' + brand + ' ' + m.id);
    rows.push([brand + '|' + m.id, brand, m.id, prod, motivo, m.label]);
  }
}
process.stdout.write(rows.map((r) => r.join('\t')).join('\n') + '\n');
