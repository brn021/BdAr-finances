/* PULSE Finanças v2 — backend (Google Apps Script, standalone project).
 *
 * Reads and writes only the v2 tabs of the BDAR FIN sheet:
 *   Config, Despesas, Pockets, Dividas, Movimentos, Compra.
 * The old tabs (Joint, Bruno, Laura, Contributions, Settlements, Log, …) are never touched.
 *
 * Install: see backend/README.md. In short: new Apps Script project → paste this file →
 * Script property PASSWORD → run setup() once → Deploy as web app.
 */

var SHEET_ID = '1IbZ8fsbxSQVY7k9psS3gTrgo6O-IhUhKELUX8-51UMM'; // BDAR FIN
var TZ = 'Europe/Dublin';

var HEADERS = /*HEADERS*/{
  Config: ["chave","valor","notas"],
  Despesas: ["id","ambito","pocket","nome","valor","periodicidade","dia","conta","ativo","notas"],
  Pockets: ["id","nome","codigo","tipo","conta","alvo","mensal_bruno","mensal_laura","ativo","notas"],
  Dividas: ["id","nome","pocket","credor","devedor","total","ativo","notas"],
  Movimentos: ["id","mes","data","quem","de","para","valor","tipo","ref","parcela","notas","anulado","criado"],
  Compra: ["grupo","descricao","valor","data","notas"]
}/*END*/;

// Columns kept as plain text so the Sheet never turns "2026-12", "2026-12-07" or "1/2" into dates.
var TEXT_COLS = {
  Config: ['chave', 'valor', 'notas'],
  Despesas: ['id', 'ambito', 'pocket', 'nome', 'periodicidade', 'conta', 'notas'],
  Pockets: ['id', 'nome', 'codigo', 'tipo', 'conta', 'notas'],
  Dividas: ['id', 'nome', 'pocket', 'credor', 'devedor', 'notas'],
  Movimentos: ['id', 'mes', 'data', 'quem', 'de', 'para', 'tipo', 'ref', 'parcela', 'notas', 'criado'],
  Compra: ['grupo', 'descricao', 'data', 'notas']
};
var CHECKBOX_COLS = { Despesas: 'ativo', Pockets: 'ativo', Dividas: 'ativo' };

// The plan agreed in December 2026. Only used by setup() when a tab does not exist yet.
var SEED = /*SEED*/{
  Config: [
    ["inicio","2026-12","Primeiro mês da versão 2"],
    ["split_bruno",50,"% do Bruno na conta conjunta; a Laura fica com o resto"],
    ["rendimento_bruno",5050,"por mês"],
    ["rendimento_laura",3600,"dois ordenados de cerca de €1,800"],
    ["parcelas_bruno",1,"em quantas transferências o Bruno divide cada destino"],
    ["parcelas_laura",2,"em quantas transferências a Laura divide cada destino"],
    ["credito_montante",540000,"PTSB"],
    ["credito_taxa",3.7,"% fixa durante 3 anos"],
    ["credito_prazo_meses",360,""],
    ["credito_fixo_meses",36,""],
    ["credito_primeira","2026-12-26","data da 1.ª prestação (confirmar)"]
  ],
  Despesas: [
    ["c_mortgage","Conjunta","Mortgage","Mortgage PTSB",2485.52,"mensal",26,"PTSB",true,"3,70% fixo 3 anos"],
    ["c_cashback","Conjunta","Mortgage","PTSB cashback 2%",-49.71,"mensal","","PTSB",true,"2% de cada prestação, pago na conta PTSB"],
    ["c_ptsb_fee","Conjunta","Bills","PTSB account fee",8,"mensal","","PTSB",true,"conta Explore, necessária para o cashback"],
    ["c_home_ins","Conjunta","Bills","Home insurance",37.58,"mensal",15,"PTSB",true,"Allianz via PTSB: €50.09 × 9 débitos (Fev–Out) ≈ €451/ano, guardado ao mês"],
    ["c_lpt","Conjunta","Bills","Property tax (LPT)",37,"mensal","","PTSB",false,"só a partir de 2028 (cerca de €445/ano)"],
    ["c_life_ins","Conjunta","Bills","Life insurance",55.67,"mensal",13,"ARrev",true,"Royal London, débito da conta da Laura desde 13/12/2026"],
    ["c_puma","Conjunta","Car","Puma payments",230,"mensal",13,"ARrev",true,"débito da conta da Laura"],
    ["c_supermarket","Conjunta","Groceries","Supermarket",600,"mensal",25,"CCrev",true,""],
    ["c_eating_out","Conjunta","Eating Out","Restaurants & Snacks",100,"mensal",25,"CCrev",true,""],
    ["c_cats","Conjunta","Cats","Cats",100,"mensal",25,"CCrev",true,""],
    ["c_electricity","Conjunta","Bills","Electricity",140,"mensal",20,"CCrev",true,""],
    ["c_kerosene","Conjunta","Bills","Kerosene",125,"mensal",1,"CCrev",true,""],
    ["c_petrol","Conjunta","Car","Petrol",120,"mensal",25,"CCrev",true,""],
    ["c_therapy","Conjunta","Health","Therapy",100,"mensal",30,"CCrev",true,""],
    ["c_car_ins","Conjunta","Car","Car insurance",67,"mensal",1,"CCrev",true,""],
    ["c_car_service","Conjunta","Car","Car service",42,"mensal",1,"CCrev",true,""],
    ["c_car_tax","Conjunta","Car","Car tax",17,"mensal",1,"CCrev",true,""],
    ["c_virgin_net","Conjunta","Bills","Virgin NET",60,"mensal",4,"CCrev",true,""],
    ["c_virgin_tlm","Conjunta","Bills","Virgin TLM",30,"mensal",5,"CCrev",true,""],
    ["c_plex","Conjunta","Bills","Plex",15,"mensal",24,"CCrev",true,""],
    ["c_tv","Conjunta","Bills","TV",10,"mensal",14,"CCrev",true,""],
    ["c_prime","Conjunta","Bills","Amazon Prime",7,"mensal",10,"CCrev",true,""],
    ["c_panda","Conjunta","Bills","Panda Trash",20.86,"mensal",10,"CCrev",true,""],
    ["c_misc","Conjunta","Buffer","Miscellaneous",100,"mensal",25,"CCrev",true,""],
    ["c_holidays","Conjunta","Holidays","Holidays",250,"mensal",25,"CCrev",false,"em pausa"],
    ["b_gym","Bruno","Subscriptions","Gym",99.99,"mensal","","BDrev",true,""],
    ["b_claude","Bruno","Subscriptions","Claude",22.14,"mensal","","BDrev",true,""],
    ["b_chatgpt","Bruno","Subscriptions","ChatGPT",103,"mensal","","BDrev",true,"Relay"],
    ["b_revolut","Bruno","Subscriptions","Revolut",8.99,"mensal","","BDrev",true,""],
    ["b_youtube","Bruno","Subscriptions","YouTube",16,"mensal","","BDrev",true,""],
    ["b_google_one","Bruno","Subscriptions","Google One",10,"mensal","","BDrev",true,""],
    ["b_free","Bruno","Free Spending","Free spending",300,"mensal","","BDrev",true,""],
    ["b_markets","Bruno","Markets","Markets",150,"mensal","","BDrev",false,"em pausa"],
    ["l_mba","Laura","MBA","MBA",804,"trimestral","","ARrev",true,"€804 de 3 em 3 meses"],
    ["l_botox","Laura","Self care","Botox",49,"mensal","","ARrev",true,""],
    ["l_chatgpt","Laura","Subscriptions","ChatGPT",23,"mensal","","ARrev",true,""],
    ["l_xiaomi","Laura","Subscriptions","Xiaomi camera",2.99,"mensal","","ARrev",true,""],
    ["l_google","Laura","Subscriptions","Google",1.99,"mensal","","ARrev",true,""],
    ["l_gym","Laura","Subscriptions","Gym",99,"mensal","","ARrev",true,""],
    ["l_free","Laura","Free Spending","Free spending",150,"mensal","","ARrev",true,"valor da versão antiga, confirmar"],
    ["l_emergency","Laura","Emergency Fund","Emergency fund",100,"mensal","","ARrev",false,"em pausa"]
  ],
  Pockets: [
    ["renovations","Renovations","RN","fundo","CCrev","",0,0,true,"valores por definir"],
    ["imprevistos","Imprevistos casa","IM","fundo","CCrev","",0,0,true,"valores por definir"],
    ["brazil","Brazil credit","BR","divida","CCrev","",0,0,true,"para devolver à Luiza e à Ana Lúcia; valores por definir"]
  ],
  Dividas: [
    ["brazil_luiza","Luiza","brazil","Luiza","Bruno e Laura","",true,"irmã da Laura; recebidos €17,000 (folha antiga); total a acertar"],
    ["brazil_ana","Ana Lúcia","brazil","Ana Lúcia","Bruno e Laura","",true,"tia da Laura; recebidos €12,000 (folha antiga); total a acertar"],
    ["acerto_laura","Laura → Bruno","","Bruno","Laura",2041,true,"Greece trip €784 · Activobank credit €860 · PT credit, repairs, Volito + dinner €237 · Luís weekend + toll €160"]
  ],
  Movimentos: [
    ["seed-acerto-20260330","2026-03","2026-03-30","Laura","ARrev","acerto_laura",170,"acerto","","","importado da tab Settlements",false,"2026-12-07T00:00:00Z"]
  ],
  Compra: [
    ["Bruno","Poupanças",17400,"",""],
    ["Bruno","CCaib (poupança mensal)",10640,"","Jul–Out 2026"],
    ["Laura","Poupanças",500,"",""],
    ["Laura","Presente Luis Antonio",2900,"",""],
    ["Laura","CCaib (poupança mensal)",2600,"","Ago–Set 2026"],
    ["Laura","Contribuição extra",1000,"2026-07-02",""],
    ["Laura","Contribuição extra",1800,"2026-07-06",""],
    ["Laura","Contribuição extra",330,"2026-07-16",""],
    ["Externo","Luiza (irmã da Laura)",17000,"","valor da folha antiga; total indicado €32k, a confirmar"],
    ["Externo","Ana Lúcia (tia da Laura)",12000,"","valor da folha antiga; total indicado €32k, a confirmar"],
    ["Custo","Solicitor",500,"2026-06-30",""],
    ["Custo","Hunter Estate Agent",10000,"2026-07-01",""],
    ["Custo","Advogado BRZ",111,"2026-07-30",""],
    ["Custo","Survey",736.77,"2026-07-31",""]
  ]
}/*END*/;

var TIPOS = ['transferencia', 'contribuicao', 'pagamento', 'gasto', 'acerto'];
var QUEM = ['Bruno', 'Laura', 'Conjunta'];
var CONFIG_EDITABLE = { split_bruno: [0, 100] };

/* ---------------- setup (run once by hand) ---------------- */

function setup() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var made = [];
  Object.keys(HEADERS).forEach(function (tab) {
    if (ss.getSheetByName(tab)) return; // never overwrite a tab that exists
    var h = HEADERS[tab];
    var rows = (SEED[tab] || []).map(function (r) { return padRow_(r, h.length); });
    var sh = ss.insertSheet(tab);
    (TEXT_COLS[tab] || []).forEach(function (col) {
      sh.getRange(1, h.indexOf(col) + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
    if (rows.length) sh.getRange(2, 1, rows.length, h.length).setValues(rows);
    if (CHECKBOX_COLS[tab] && rows.length) sh.getRange(2, h.indexOf(CHECKBOX_COLS[tab]) + 1, rows.length, 1).insertCheckboxes();
    sh.setFrozenRows(1);
    made.push(tab);
  });
  var msg = made.length ? 'Tabs criadas: ' + made.join(', ') : 'Nada a criar: as tabs v2 já existem.';
  Logger.log(msg);
  return msg;
}

/* ---------------- web app ---------------- */

function doGet() {
  return json_({ ok: true, app: 'pulse-financas-v2' });
}

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var pw = PropertiesService.getScriptProperties().getProperty('PASSWORD');
    if (!pw) out = { ok: false, error: 'Falta definir a password (Script property PASSWORD).' };
    else if (typeof body.password !== 'string' || body.password !== pw) out = { ok: false, error: 'auth' };
    else out = route_(body);
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(out);
}

function route_(b) {
  switch (b.action) {
    case 'state': return { ok: true, data: readState_() };
    case 'addMov': return withLock_(function () { addMov_(b.mov); return { ok: true, data: readState_() }; });
    case 'undoMov': return withLock_(function () { undoMov_(b.id); return { ok: true, data: readState_() }; });
    case 'setActive': return withLock_(function () { setActive_(b.id, b.value); return { ok: true, data: readState_() }; });
    case 'setConfig': return withLock_(function () { setConfig_(b.key, b.value); return { ok: true, data: readState_() }; });
    default: return { ok: false, error: 'Ação desconhecida.' };
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'A folha está ocupada, tenta outra vez.' };
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------------- reading ---------------- */

function readState_() {
  return {
    config: readTab_('Config'), despesas: readTab_('Despesas'), pockets: readTab_('Pockets'),
    dividas: readTab_('Dividas'), movimentos: readTab_('Movimentos'), compra: readTab_('Compra')
  };
}

function sheet_(tab) {
  var sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(tab);
  if (!sh) throw new Error('Falta a tab "' + tab + '". Corre setup() no Apps Script.');
  return sh;
}

// Rows become objects keyed by header name, so columns can be moved in the Sheet.
function readTab_(tab) {
  var values = sheet_(tab).getDataRange().getValues();
  if (!values.length) return [];
  var head = values[0].map(function (h) { return String(h).trim(); });
  HEADERS[tab].forEach(function (h) {
    if (head.indexOf(h) < 0) throw new Error('A tab "' + tab + '" não tem a coluna "' + h + '".');
  });
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (row.every(function (v) { return v === '' || v === null; })) continue;
    var o = {};
    head.forEach(function (h, i) { if (h) o[h] = clean_(h, row[i]); });
    out.push(o);
  }
  return out;
}

function clean_(header, v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (header === 'mes') return Utilities.formatDate(v, TZ, 'yyyy-MM');
    if (header === 'criado') return Utilities.formatDate(v, TZ, "yyyy-MM-dd'T'HH:mm:ss");
    return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  }
  if (typeof v === 'string') return v.trim();
  return v;
}

/* ---------------- writing ---------------- */

function addMov_(m) {
  if (!m || typeof m !== 'object') throw new Error('Movimento em falta.');
  var row = {
    id: id_(m.id, 'id'),
    mes: mes_(m.mes),
    data: date_(m.data),
    quem: oneOf_(m.quem, QUEM, 'quem'),
    de: key_(m.de, 'de', true),
    para: key_(m.para, 'para', true),
    valor: money_(m.valor),
    tipo: oneOf_(m.tipo, TIPOS, 'tipo'),
    ref: text_(m.ref, 'ref', 40),
    parcela: parcela_(m.parcela),
    notas: text_(m.notas, 'notas', 200),
    anulado: false,
    criado: Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss")
  };
  if (!row.de && !row.para) throw new Error('Falta de onde ou para onde vai o dinheiro.');

  var sh = sheet_('Movimentos');
  var current = readTab_('Movimentos');
  var same = current.filter(function (x) { return x.id === row.id; });
  if (same.length) {
    // A repeated request (e.g. the phone retried) must never write the movement twice.
    var s = same[0];
    var unchanged = s.mes === row.mes && s.data === row.data && s.quem === row.quem && s.para === row.para &&
      Math.abs(Number(s.valor) - row.valor) < 0.005 && s.parcela === row.parcela;
    if (unchanged) return 'unchanged';
    throw new Error('Já existe um movimento com este id e valores diferentes.');
  }
  if (row.parcela) {
    var taken = current.filter(function (x) { return x.parcela === row.parcela && !isTrue_(x.anulado); });
    if (taken.length) throw new Error('Esta transferência já está marcada como feita (' + (taken[0].ref || row.parcela) + ').');
  }
  sh.appendRow(HEADERS.Movimentos.map(function (h) { return row[h]; }));
  return 'added';
}

function undoMov_(id) {
  id = id_(id, 'id');
  var r = findRow_('Movimentos', 'id', id);
  if (!r) throw new Error('Movimento não encontrado.');
  setCell_('Movimentos', r, 'anulado', true);
}

function setActive_(id, value) {
  id = id_(id, 'id');
  if (typeof value !== 'boolean') throw new Error('ativo: usa true ou false.');
  var r = findRow_('Despesas', 'id', id);
  if (!r) throw new Error('Despesa não encontrada.');
  setCell_('Despesas', r, 'ativo', value);
}

function setConfig_(key, value) {
  var lim = CONFIG_EDITABLE[key];
  if (!lim) throw new Error('Esta definição só se muda na folha.');
  var n = Number(value);
  if (!isFinite(n) || n < lim[0] || n > lim[1]) throw new Error(key + ': usa um número de ' + lim[0] + ' a ' + lim[1] + '.');
  var r = findRow_('Config', 'chave', key);
  if (!r) throw new Error('Definição não encontrada.');
  setCell_('Config', r, 'valor', Math.round(n * 100) / 100);
}

function findRow_(tab, col, value) {
  var values = sheet_(tab).getDataRange().getValues();
  var c = values[0].map(String).indexOf(col);
  for (var r = 1; r < values.length; r++) if (String(values[r][c]).trim() === value) return r + 1;
  return 0;
}

function setCell_(tab, row, col, value) {
  var sh = sheet_(tab);
  var c = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String).indexOf(col);
  sh.getRange(row, c + 1).setValue(value);
}

/* ---------------- validation ---------------- */

function id_(v, at) {
  if (typeof v !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(v)) throw new Error(at + ': id inválido.');
  return v;
}
function key_(v, at, optional) {
  if (optional && (v == null || v === '')) return '';
  if (typeof v !== 'string' || !/^[A-Za-z0-9_]{1,40}$/.test(v)) throw new Error(at + ': conta ou pocket inválido.');
  return v;
}
function mes_(v) {
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new Error('mes: usa AAAA-MM.');
  return v;
}
function date_(v) {
  var ok = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (ok) { var d = new Date(v + 'T12:00:00Z'); ok = !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; }
  if (!ok) throw new Error('data: usa uma data real AAAA-MM-DD.');
  return v;
}
function money_(v) {
  var n = typeof v === 'number' ? v : NaN;
  if (!isFinite(n) || n <= 0 || n > 1000000) throw new Error('valor: usa um número maior que 0.');
  return Math.round(n * 100) / 100;
}
function oneOf_(v, list, at) {
  if (list.indexOf(v) < 0) throw new Error(at + ': valor inválido.');
  return v;
}
function parcela_(v) {
  if (v == null || v === '') return '';
  if (typeof v !== 'string' || !/^\d{4}-\d{2}\|[a-z0-9_-]{1,60}\|[1-9]\/[1-9]$/.test(v)) throw new Error('parcela inválida.');
  return v;
}
function text_(v, at, max) {
  if (v == null || v === '') return '';
  if (typeof v !== 'string') throw new Error(at + ': texto inválido.');
  var s = v.trim();
  if (s.length > max) throw new Error(at + ': no máximo ' + max + ' caracteres.');
  if (/^[=+\-@]/.test(s)) throw new Error(at + ': não pode começar por =, +, - ou @.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)) throw new Error(at + ': tem caracteres inválidos.');
  return s;
}

/* ---------------- helpers ---------------- */

function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function padRow_(r, n) { var out = r.slice(0, n); while (out.length < n) out.push(''); return out; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
