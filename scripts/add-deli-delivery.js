// One-off patch of lib/taxonomy.json: replaces Deli's single "delivery" topic with the Delivery Apps (da_*) and Tu Delivery (td_*)
// topics of Fudo, translated to Brazilian Portuguese and adapted to Deli ("Seu Delivery Próprio" = the online store, "loja online"; iFood, 99Food, Keeta).
// Fudo Pagos has no Deli equivalent, so it is not carried over.
// Usage: node scripts/add-deli-delivery.js   (running it twice gives the same result)
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, '..', 'lib', 'taxonomy.json');
const slug = (s) => s.replace(/\*\*/g, '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const opts = (list) => list.map((label) => ({ id: slug(label), label }));

const TOPICS = [
  {
    id: 'da_configuracao', label: 'a configuração da integração com os apps de delivery', kw: ['ifood', '99food', 'keeta', 'apps de delivery', 'integração', 'integracao'],
    promoter: [
      'Os **produtos** do app se associam bem aos do Deli',
      'Consigo **manter minha loja** atualizada pelo Deli (produtos, preços, horários e estoque)',
      '**Ativar a integração** foi simples e rápido',
      'Consigo gerenciar **várias lojas ou unidades** sem problemas',
    ],
    detractor: [
      'O processo para **ativar a integração** foi lento ou complicado',
      'Preciso entrar no app para alterar **produtos, preços, horários ou estoque**',
      'Chegam **produtos genéricos** porque não se associam bem ao Deli',
      'Tenho dificuldade para gerenciar **várias lojas ou unidades** integradas',
    ],
  },
  {
    id: 'da_pedidos', label: 'o recebimento e a gestão dos pedidos dos apps', kw: ['pedidos dos apps', 'não entram', 'nao entram', 'duplicad', 'comanda'],
    promoter: [
      '**Todos os pedidos entram** sem falhas',
      'As **comandas** dos pedidos dos apps são impressas corretamente e a tempo',
      'Os **status do pedido** coincidem com o app e cancelar pelo Deli é simples',
      'Os pedidos **chegam ao Deli na hora**',
    ],
    detractor: [
      'Os **status do pedido** não coincidem com o app ou tenho dificuldade para cancelar',
      'Os pedidos **demoram para chegar** ao Deli',
      'Há pedidos que **não entram ou são duplicados**',
      'As **comandas** dos pedidos dos apps não são impressas ou saem com erros',
    ],
  },
  {
    id: 'da_valores', label: 'os valores, pagamentos e relatórios dos pedidos dos apps', kw: ['não batem', 'nao batem', 'repasse', 'valor', 'nota fiscal'],
    promoter: [
      'Os **valores** de cada pedido são registrados corretamente',
      'A **emissão de notas fiscais** dos pedidos dos apps funciona bem',
      'As **formas de pagamento** de cada pedido são registradas corretamente',
      'As **vendas no Deli batem** com o que o app me repassa',
      'Os **relatórios** mostram bem as vendas de cada app',
    ],
    detractor: [
      'Os **relatórios** não me dão a visibilidade de que preciso por app',
      'Tenho problemas para **emitir notas fiscais** dos pedidos dos apps',
      'As **formas de pagamento** dos pedidos são registradas incorretamente',
      'Os **valores** dos pedidos (descontos, promoções, frete) não batem',
      'As **vendas no Deli não batem** com o que o app me repassa',
    ],
  },
  {
    id: 'td_loja', label: 'a configuração da minha loja online', kw: ['loja online', 'cardápio digital', 'cardapio digital', 'zonas de entrega', 'horários', 'pagamento online'],
    promoter: [
      'Possibilidade de configurar **formas de pagamento** para o cliente',
      'Facilidade para configurar **zonas** e **taxas de entrega** para o cliente',
      '**Clareza** dos custos associados à forma de pagamento escolhida pelo cliente',
      'Facilidade para configurar os **horários** e/ou a **disponibilidade dos produtos**',
      'A possibilidade de **personalizar** o estilo da minha loja online',
    ],
    detractor: [
      'A configuração de **horários** e **disponibilidade dos produtos** é limitada',
      'As **formas de pagamento** oferecidas ao cliente não são suficientes',
      'Os **custos associados** à forma de pagamento escolhida pelo cliente',
      'Tenho dificuldade para configurar o **estilo** da minha loja online',
      'Não entendo como configurar as **zonas** e/ou **taxas de entrega** para o cliente',
    ],
  },
  {
    id: 'td_integracao', label: 'a integração da loja online com meu sistema Deli', kw: ['cardápio do site', 'visibilidade'],
    promoter: [
      'Configuração do **cardápio** da minha loja online a partir do meu sistema Deli',
      'Poder **gerenciar os pedidos** a partir do meu sistema Deli',
      'Contar com os **resultados** do "Seu Delivery Próprio" nos relatórios do meu sistema Deli',
    ],
    detractor: [
      'Não estou satisfeito(a) com a **visibilidade** do "Seu Delivery Próprio" nos relatórios do meu sistema Deli',
      'Dificuldade para **gerenciar os pedidos** da loja online a partir do meu sistema Deli',
      'Dificuldade para configurar o **cardápio** da minha loja online a partir do meu sistema Deli',
    ],
  },
  {
    id: 'td_logistica', label: 'o serviço logístico integrado', kw: ['entregador', 'logístic', 'logistic', 'entrega', 'motoboy', 'frete'],
    promoter: [
      '**Resolução de dúvidas** sobre o status das entregas',
      'Facilidade para **solicitar** e **gerenciar** uma entrega',
      '**Custo da entrega** do serviço logístico',
      '**Disponibilidade** de entregadores',
      '**Cobertura** de entregas na minha região',
    ],
    detractor: [
      'Não estou satisfeito(a) com o **atendimento sobre entregas**',
      'Os serviços logísticos oferecidos não têm **cobertura na minha região**',
      'A **disponibilidade de entregadores** é insuficiente',
      '**Custo da entrega** do serviço logístico',
      'Dificuldade para **solicitar** e/ou **gerenciar uma entrega**',
    ],
  },
  {
    id: 'td_marketing', label: 'as ferramentas de marketing', kw: ['marketing', 'campanha', 'cupom', 'cupons', 'whatsapp', 'meta', 'pixel'],
    promoter: [
      'Possibilidade de fazer **campanhas por WhatsApp**',
      '**Clareza** sobre os custos cobrados pelas mensagens de WhatsApp',
      'Acesso a **relatórios dos meus clientes** da loja online',
      'Possibilidade de emitir **cupons de desconto** na minha loja online',
      'Possibilidade de integrar **anúncios da Meta (pixel)** à minha loja online e aumentar as vendas',
    ],
    detractor: [
      'A integração com **anúncios da Meta (pixel)** não funciona ou é difícil de configurar',
      'As **campanhas por WhatsApp** são limitadas ou difíceis de usar',
      'As **estatísticas dos meus clientes** da loja online não são suficientes',
      'Não estou satisfeito(a) com a emissão de **cupons de desconto** na minha loja online',
      'Não entendo os **custos cobrados** pelo envio de mensagens de WhatsApp',
    ],
  },
  {
    id: 'td_agente', label: 'o agente de vendas com IA', kw: ['agente', 'ia ', ' ia', 'inteligência artificial', 'inteligencia artificial', 'robô', 'bot'],
    promoter: [
      'Facilidade para **vincular** e/ou **configurar** o agente de vendas com **IA**',
      'Qualidade da **resolução de dúvidas** dos clientes',
      'Capacidade de **automatizar o recebimento de pedidos** e convertê-los em vendas',
    ],
    detractor: [
      'O agente de vendas com **IA não responde corretamente**',
      'Nunca consegui **vincular** e/ou **configurar** o agente de vendas com **IA**',
      'O agente de vendas com **IA me dá mais trabalho do que antes**',
      'Parece corretamente configurado, mas **não responde às mensagens**',
    ],
  },
];

const t = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const ids = new Set(TOPICS.map((x) => x.id));
// td_custo is not carried over: Seu Delivery Próprio is included in the plan and charges nothing per order.
const GONE = ['delivery', 'td_custo'];
t.deli.motivos = t.deli.motivos.filter((m) => !GONE.includes(m.id) && !ids.has(m.id));
for (const x of TOPICS) t.deli.motivos.push({ id: x.id, label: x.label, promoter: opts(x.promoter), detractor: opts(x.detractor) });
for (const g of GONE) delete t._keywords.deli[g];
for (const x of TOPICS) t._keywords.deli[x.id] = x.kw;
fs.writeFileSync(FILE, JSON.stringify(t, null, 1) + '\n');
console.log('deli topics:', t.deli.motivos.map((m) => m.id).join(', '));
