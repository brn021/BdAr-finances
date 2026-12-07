/* PULSE Finanças v2 — pure logic shared by the app (window.Core) and the tests (require).
   No DOM, no network. Everything the screens show is computed here from the sheet rows. */
(function (root, factory) {
  const C = factory();
  if (typeof module === 'object' && module.exports) module.exports = C; else root.Core = C;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const MES_LONGO = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const MES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  // Where money lives. The short code is what goes in the bank transfer reference.
  const ACCOUNTS = {
    CCrev: { nome: 'Revolut conjunta', code: 'CC' },
    PTSB: { nome: 'PTSB conjunta', code: 'PT' },
    BDrev: { nome: 'Revolut Bruno', code: 'BD' },
    ARrev: { nome: 'Revolut Laura', code: 'AR' },
    BDaib: { nome: 'AIB Bruno', code: 'BA' },
    ARaib: { nome: 'AIB Laura', code: 'LA' }
  };
  const PEOPLE = ['Bruno', 'Laura'];
  const OWN = { Bruno: 'BDrev', Laura: 'ARrev' };
  const PAYROLL = { Bruno: 'BDaib', Laura: 'ARaib' };

  // Tab layouts. The backend creates these tabs with exactly these headers.
  const HEADERS = {
    Config: ['chave', 'valor', 'notas'],
    Despesas: ['id', 'ambito', 'pocket', 'nome', 'valor', 'periodicidade', 'dia', 'conta', 'ativo', 'notas'],
    Pockets: ['id', 'nome', 'codigo', 'tipo', 'conta', 'alvo', 'mensal_bruno', 'mensal_laura', 'ativo', 'notas'],
    Dividas: ['id', 'nome', 'pocket', 'credor', 'devedor', 'total', 'ativo', 'notas'],
    Movimentos: ['id', 'mes', 'data', 'quem', 'de', 'para', 'valor', 'tipo', 'ref', 'parcela', 'notas', 'anulado', 'criado'],
    Compra: ['grupo', 'descricao', 'valor', 'data', 'notas']
  };

  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const num = v => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null || v === '') return 0;
    const n = Number(String(v).replace(/[€\s]/g, '').replace(',', '.'));
    return isFinite(n) ? n : 0;
  };
  const bool = v => v === true || v === 1 || String(v).toUpperCase() === 'TRUE';

  function cfg(state, key, def) {
    const row = (state.config || []).find(c => c.chave === key);
    return row && row.valor !== '' && row.valor != null ? row.valor : def;
  }

  /* ---------- months ---------- */
  const pad = n => String(n).padStart(2, '0');
  function monthOf(dateStr) { return String(dateStr).slice(0, 7); }
  function addMonths(mes, k) {
    const [y, m] = mes.split('-').map(Number);
    const t = y * 12 + (m - 1) + k;
    return Math.floor(t / 12) + '-' + pad(t % 12 + 1);
  }
  function monthIndex(mes) { const [y, m] = mes.split('-').map(Number); return y * 12 + m - 1; }
  function mesLongo(mes) { const [y, m] = mes.split('-').map(Number); return MES_LONGO[m - 1] + ' ' + y; }
  function mesChip(mes) { const [y, m] = mes.split('-').map(Number); return MES[m - 1] + ' ' + String(y).slice(2); }
  function diaCurto(dateStr) {
    if (!dateStr) return '';
    const [, m, d] = String(dateStr).split('-').map(Number);
    return d + ' ' + MES_CURTO[m - 1];
  }

  /* ---------- budget ---------- */
  function monthly(line) {
    const v = num(line.valor);
    const p = String(line.periodicidade || 'mensal').toLowerCase();
    if (p === 'trimestral') return v / 3;
    if (p === 'anual') return v / 12;
    return v;
  }

  function joint(state) {
    const lines = (state.despesas || []).filter(l => l.ambito === 'Conjunta');
    const byConta = {};
    let total = 0, cashback = 0;
    lines.filter(l => bool(l.ativo)).forEach(l => {
      const m = monthly(l);
      total += m;
      if (m < 0) cashback += m;
      byConta[l.conta] = (byConta[l.conta] || 0) + m;
    });
    const pb = Math.min(100, Math.max(0, num(cfg(state, 'split_bruno', 50))));
    const shareB = total * pb / 100;
    const rounded = {};
    Object.keys(byConta).forEach(k => { rounded[k] = r2(byConta[k]); });
    return {
      lines,
      total: r2(total),
      cashback: r2(cashback),
      byConta: rounded,
      split: { Bruno: pb, Laura: r2(100 - pb) },
      share: { Bruno: r2(shareB), Laura: r2(total - shareB) },
      // Joint bills paid straight from someone's own account count towards their share.
      direct: { Bruno: r2(byConta[OWN.Bruno] || 0), Laura: r2(byConta[OWN.Laura] || 0) }
    };
  }

  function personal(state, who) {
    const lines = (state.despesas || []).filter(l => l.ambito === who);
    const total = lines.filter(l => bool(l.ativo)).reduce((s, l) => s + monthly(l), 0);
    return { lines, total: r2(total) };
  }

  function activePockets(state) { return (state.pockets || []).filter(p => bool(p.ativo)); }

  /* Each stream is one recurring transfer. Its parcels for a given month are what the Guia ticks. */
  function streams(state) {
    const j = joint(state);
    const out = [];
    PEOPLE.forEach(w => {
      const lw = w.toLowerCase();
      const n = Math.max(1, Math.min(4, Math.round(num(cfg(state, 'parcelas_' + lw, 1))) || 1));
      const cc = r2(j.share[w] - j.direct[w]);
      if (cc > 0) out.push({ key: lw + '-cc', quem: w, de: PAYROLL[w], para: 'CCrev', code: 'CC', valor: cc, parcelas: n, label: 'Revolut conjunta' });
      const own = r2(personal(state, w).total + j.direct[w]);
      if (own > 0) out.push({ key: lw + '-' + ACCOUNTS[OWN[w]].code.toLowerCase(), quem: w, de: PAYROLL[w], para: OWN[w], code: ACCOUNTS[OWN[w]].code, valor: own, parcelas: n, label: ACCOUNTS[OWN[w]].nome });
      activePockets(state).forEach(p => {
        const v = r2(num(p['mensal_' + lw]));
        if (v > 0) out.push({ key: lw + '-' + p.id, quem: w, de: PAYROLL[w], para: p.id, code: String(p.codigo || p.id.slice(0, 2)).toUpperCase(), valor: v, parcelas: n, label: p.nome });
      });
    });
    const pt = r2(j.byConta.PTSB || 0);
    if (pt > 0) out.push({ key: 'conjunta-pt', quem: 'Conjunta', de: 'CCrev', para: 'PTSB', code: 'PT', valor: pt, parcelas: 1, label: 'PTSB conjunta (crédito)' });
    return out;
  }

  // e.g. "CC DEZ26 L1/2": destination, month it pays, who (B/L) and parcel. Short enough for any bank reference.
  function refFor(code, mes, k, n, quem) {
    const [y, m] = mes.split('-').map(Number);
    const who = quem === 'Bruno' ? 'B' : quem === 'Laura' ? 'L' : '';
    const tail = who + (n > 1 ? k + '/' + n : '');
    return code + ' ' + MES[m - 1] + String(y).slice(2) + (tail ? ' ' + tail : '');
  }

  function parcels(stream, mes) {
    const n = stream.parcelas;
    const cents = Math.round(stream.valor * 100);
    const base = Math.floor(cents / n);
    let extra = cents - base * n;
    const out = [];
    for (let k = 1; k <= n; k++) {
      const c = base + (extra > 0 ? 1 : 0);
      if (extra > 0) extra--;
      out.push({
        id: mes + '|' + stream.key + '|' + k + '/' + n,
        mes, k, n, stream: stream.key, quem: stream.quem, de: stream.de, para: stream.para,
        label: stream.label, code: stream.code, valor: c / 100, ref: refFor(stream.code, mes, k, n, stream.quem)
      });
    }
    return out;
  }

  function movs(state) { return (state.movimentos || []).filter(m => !bool(m.anulado)); }

  /* Everything to do for one month, with the movement that settled each parcel (if any).
     The month a transfer counts for comes from the parcel, never from the day it was made. */
  function monthItems(state, mes) {
    const done = movs(state).filter(m => m.mes === mes && m.tipo === 'transferencia');
    const byParcel = {};
    done.forEach(m => { if (m.parcela) byParcel[m.parcela] = m; });
    const items = [];
    streams(state).forEach(s => parcels(s, mes).forEach(p => items.push(Object.assign(p, { mov: byParcel[p.id] || null }))));
    // Transfers recorded for a parcel the plan no longer has (values changed later) still show as done.
    const known = new Set(items.map(i => i.id));
    done.filter(m => !m.parcela || !known.has(m.parcela)).forEach(m => items.push({
      id: m.parcela || m.id, mes, k: 1, n: 1, stream: 'antigo', quem: m.quem, de: m.de, para: m.para,
      label: destName(state, m.para), code: '', valor: num(m.valor), ref: m.ref || '', mov: m, orphan: true
    }));
    return items;
  }

  function monthList(state, today) {
    const start = String(cfg(state, 'inicio', monthOf(today)));
    let end = addMonths(monthOf(today), 1);
    movs(state).forEach(m => { if (m.tipo === 'transferencia' && /^\d{4}-\d{2}$/.test(m.mes) && m.mes > end) end = m.mes; });
    const out = [];
    for (let mes = start; monthIndex(mes) <= monthIndex(end) && out.length < 60; mes = addMonths(mes, 1)) {
      const items = monthItems(state, mes);
      const done = items.filter(i => i.mov).length;
      out.push({ mes, total: items.length, done, complete: items.length > 0 && done === items.length });
    }
    return out;
  }

  // The Guia opens on the oldest month that still has something to do.
  function defaultMonth(state, today) {
    const list = monthList(state, today);
    const open = list.find(m => !m.complete && m.total > 0);
    return open ? open.mes : (list.length ? list[list.length - 1].mes : monthOf(today));
  }

  /* ---------- pockets, debts, mortgage ---------- */
  function fund(state, pid) {
    let saldo = 0, saida = 0;
    const contrib = { Bruno: 0, Laura: 0 };
    movs(state).forEach(m => {
      const v = num(m.valor);
      if (m.para === pid && (m.tipo === 'transferencia' || m.tipo === 'contribuicao')) {
        saldo += v;
        if (contrib[m.quem] != null) contrib[m.quem] += v;
      } else if (m.de === pid && (m.tipo === 'gasto' || m.tipo === 'pagamento')) {
        saldo -= v; saida += v;
      }
    });
    return { saldo: r2(saldo), saida: r2(saida), contrib: { Bruno: r2(contrib.Bruno), Laura: r2(contrib.Laura) } };
  }

  function debt(state, d) {
    const total = num(d.total);
    const list = movs(state).filter(m => m.para === d.id && (m.tipo === 'pagamento' || m.tipo === 'acerto'));
    const pago = list.reduce((s, m) => s + num(m.valor), 0);
    return {
      total: r2(total), known: total > 0, pago: r2(pago),
      falta: r2(Math.max(0, total - pago)),
      pct: total > 0 ? Math.min(100, pago / total * 100) : 0,
      movimentos: list.slice().sort((a, b) => String(b.data).localeCompare(String(a.data)))
    };
  }

  function mortgage(state, today) {
    const line = (state.despesas || []).find(l => l.id === 'c_mortgage');
    const P = num(cfg(state, 'credito_montante', 0));
    const rate = num(cfg(state, 'credito_taxa', 0)) / 100 / 12;
    const pmt = line ? num(line.valor) : 0;
    const first = String(cfg(state, 'credito_primeira', ''));
    const fixo = num(cfg(state, 'credito_fixo_meses', 0));
    if (!P || !pmt || !/^\d{4}-\d{2}-\d{2}$/.test(first)) return null;
    // Payments made so far: one per month from the first payment date, up to today.
    let k = 0;
    if (today >= first) {
      k = monthIndex(monthOf(today)) - monthIndex(monthOf(first)) + 1;
      if (today.slice(8) < first.slice(8)) k -= 1;
    }
    k = Math.max(0, Math.min(k, num(cfg(state, 'credito_prazo_meses', 360))));
    const g = Math.pow(1 + rate, k);
    const saldo = rate ? P * g - pmt * (g - 1) / rate : P - pmt * k;
    return {
      prestacao: pmt, dia: line && line.dia, taxa: num(cfg(state, 'credito_taxa', 0)), montante: P,
      pagas: k, saldo: r2(Math.max(0, saldo)),
      fimFixo: fixo ? addMonths(monthOf(first), fixo - 1) : ''
    };
  }

  /* ---------- people ---------- */
  function person(state, who) {
    const j = joint(state);
    const pers = personal(state, who);
    const lw = who.toLowerCase();
    const pockets = activePockets(state).reduce((s, p) => s + num(p['mensal_' + lw]), 0);
    const income = num(cfg(state, 'rendimento_' + lw, 0));
    return {
      income, share: j.share[who], personal: pers.total, direct: j.direct[who], pockets: r2(pockets),
      sobra: r2(income - j.share[who] - pers.total - pockets)
    };
  }

  function destName(state, id) {
    if (ACCOUNTS[id]) return ACCOUNTS[id].nome;
    const p = (state.pockets || []).find(x => x.id === id);
    if (p) return p.nome;
    const d = (state.dividas || []).find(x => x.id === id);
    if (d) return d.nome;
    return id || '';
  }

  function history(state, who) {
    return movs(state)
      .filter(m => !who || m.quem === who)
      .slice()
      .sort((a, b) => String(b.mes).localeCompare(String(a.mes)) || String(b.data).localeCompare(String(a.data)) || String(b.criado).localeCompare(String(a.criado)));
  }

  function newId(prefix) {
    const rnd = Math.random().toString(36).slice(2, 8);
    return (prefix || 'mov') + '-' + Date.now().toString(36) + '-' + rnd;
  }

  /* ---------- the agreed plan (Dec 2026); the backend seeds the sheet with this ---------- */
  const SEED = {
    Config: [
      ['inicio', '2026-12', 'Primeiro mês da versão 2'],
      ['split_bruno', 50, '% do Bruno na conta conjunta; a Laura fica com o resto'],
      ['rendimento_bruno', 5050, 'por mês'],
      ['rendimento_laura', 3600, 'dois ordenados de cerca de €1,800'],
      ['parcelas_bruno', 1, 'em quantas transferências o Bruno divide cada destino'],
      ['parcelas_laura', 2, 'em quantas transferências a Laura divide cada destino'],
      ['credito_montante', 540000, 'PTSB'],
      ['credito_taxa', 3.7, '% fixa durante 3 anos'],
      ['credito_prazo_meses', 360, ''],
      ['credito_fixo_meses', 36, ''],
      ['credito_primeira', '2026-12-26', 'data da 1.ª prestação (confirmar)']
    ],
    Despesas: [
      ['c_mortgage', 'Conjunta', 'Mortgage', 'Mortgage PTSB', 2485.52, 'mensal', 26, 'PTSB', true, '3,70% fixo 3 anos'],
      ['c_cashback', 'Conjunta', 'Mortgage', 'PTSB cashback 2%', -49.71, 'mensal', '', 'PTSB', true, '2% de cada prestação, pago na conta PTSB'],
      ['c_ptsb_fee', 'Conjunta', 'Bills', 'PTSB account fee', 8, 'mensal', '', 'PTSB', true, 'conta Explore, necessária para o cashback'],
      ['c_home_ins', 'Conjunta', 'Bills', 'Home insurance', 37.58, 'mensal', 15, 'PTSB', true, 'Allianz via PTSB: €50.09 × 9 débitos (Fev–Out) ≈ €451/ano, guardado ao mês'],
      ['c_lpt', 'Conjunta', 'Bills', 'Property tax (LPT)', 37, 'mensal', '', 'PTSB', false, 'só a partir de 2028 (cerca de €445/ano)'],
      ['c_life_ins', 'Conjunta', 'Bills', 'Life insurance', 55.67, 'mensal', 13, 'ARrev', true, 'Royal London, débito da conta da Laura desde 13/12/2026'],
      ['c_puma', 'Conjunta', 'Car', 'Puma payments', 230, 'mensal', 13, 'ARrev', true, 'débito da conta da Laura'],
      ['c_supermarket', 'Conjunta', 'Groceries', 'Supermarket', 600, 'mensal', 25, 'CCrev', true, ''],
      ['c_eating_out', 'Conjunta', 'Eating Out', 'Restaurants & Snacks', 100, 'mensal', 25, 'CCrev', true, ''],
      ['c_cats', 'Conjunta', 'Cats', 'Cats', 100, 'mensal', 25, 'CCrev', true, ''],
      ['c_electricity', 'Conjunta', 'Bills', 'Electricity', 140, 'mensal', 20, 'CCrev', true, ''],
      ['c_kerosene', 'Conjunta', 'Bills', 'Kerosene', 125, 'mensal', 1, 'CCrev', true, ''],
      ['c_petrol', 'Conjunta', 'Car', 'Petrol', 120, 'mensal', 25, 'CCrev', true, ''],
      ['c_therapy', 'Conjunta', 'Health', 'Therapy', 100, 'mensal', 30, 'CCrev', true, ''],
      ['c_car_ins', 'Conjunta', 'Car', 'Car insurance', 67, 'mensal', 1, 'CCrev', true, ''],
      ['c_car_service', 'Conjunta', 'Car', 'Car service', 42, 'mensal', 1, 'CCrev', true, ''],
      ['c_car_tax', 'Conjunta', 'Car', 'Car tax', 17, 'mensal', 1, 'CCrev', true, ''],
      ['c_virgin_net', 'Conjunta', 'Bills', 'Virgin NET', 60, 'mensal', 4, 'CCrev', true, ''],
      ['c_virgin_tlm', 'Conjunta', 'Bills', 'Virgin TLM', 30, 'mensal', 5, 'CCrev', true, ''],
      ['c_plex', 'Conjunta', 'Bills', 'Plex', 15, 'mensal', 24, 'CCrev', true, ''],
      ['c_tv', 'Conjunta', 'Bills', 'TV', 10, 'mensal', 14, 'CCrev', true, ''],
      ['c_prime', 'Conjunta', 'Bills', 'Amazon Prime', 7, 'mensal', 10, 'CCrev', true, ''],
      ['c_panda', 'Conjunta', 'Bills', 'Panda Trash', 20.86, 'mensal', 10, 'CCrev', true, ''],
      ['c_misc', 'Conjunta', 'Buffer', 'Miscellaneous', 100, 'mensal', 25, 'CCrev', true, ''],
      ['c_holidays', 'Conjunta', 'Holidays', 'Holidays', 250, 'mensal', 25, 'CCrev', false, 'em pausa'],
      ['b_gym', 'Bruno', 'Subscriptions', 'Gym', 99.99, 'mensal', '', 'BDrev', true, ''],
      ['b_claude', 'Bruno', 'Subscriptions', 'Claude', 22.14, 'mensal', '', 'BDrev', true, ''],
      ['b_chatgpt', 'Bruno', 'Subscriptions', 'ChatGPT', 103, 'mensal', '', 'BDrev', true, 'Relay'],
      ['b_revolut', 'Bruno', 'Subscriptions', 'Revolut', 8.99, 'mensal', '', 'BDrev', true, ''],
      ['b_youtube', 'Bruno', 'Subscriptions', 'YouTube', 16, 'mensal', '', 'BDrev', true, ''],
      ['b_google_one', 'Bruno', 'Subscriptions', 'Google One', 10, 'mensal', '', 'BDrev', true, ''],
      ['b_free', 'Bruno', 'Free Spending', 'Free spending', 300, 'mensal', '', 'BDrev', true, ''],
      ['b_markets', 'Bruno', 'Markets', 'Markets', 150, 'mensal', '', 'BDrev', false, 'em pausa'],
      ['l_mba', 'Laura', 'MBA', 'MBA', 804, 'trimestral', '', 'ARrev', true, '€804 de 3 em 3 meses'],
      ['l_botox', 'Laura', 'Self care', 'Botox', 49, 'mensal', '', 'ARrev', true, ''],
      ['l_chatgpt', 'Laura', 'Subscriptions', 'ChatGPT', 23, 'mensal', '', 'ARrev', true, ''],
      ['l_xiaomi', 'Laura', 'Subscriptions', 'Xiaomi camera', 2.99, 'mensal', '', 'ARrev', true, ''],
      ['l_google', 'Laura', 'Subscriptions', 'Google', 1.99, 'mensal', '', 'ARrev', true, ''],
      ['l_gym', 'Laura', 'Subscriptions', 'Gym', 99, 'mensal', '', 'ARrev', true, ''],
      ['l_free', 'Laura', 'Free Spending', 'Free spending', 150, 'mensal', '', 'ARrev', true, 'valor da versão antiga, confirmar'],
      ['l_emergency', 'Laura', 'Emergency Fund', 'Emergency fund', 100, 'mensal', '', 'ARrev', false, 'em pausa']
    ],
    Pockets: [
      ['renovations', 'Renovations', 'RN', 'fundo', 'CCrev', '', 0, 0, true, 'valores por definir'],
      ['imprevistos', 'Imprevistos casa', 'IM', 'fundo', 'CCrev', '', 0, 0, true, 'valores por definir'],
      ['brazil', 'Brazil credit', 'BR', 'divida', 'CCrev', '', 0, 0, true, 'para devolver à Luiza e à Ana Lúcia; valores por definir']
    ],
    Dividas: [
      ['brazil_luiza', 'Luiza', 'brazil', 'Luiza', 'Bruno e Laura', '', true, 'irmã da Laura; recebidos €17,000 (folha antiga); total a acertar'],
      ['brazil_ana', 'Ana Lúcia', 'brazil', 'Ana Lúcia', 'Bruno e Laura', '', true, 'tia da Laura; recebidos €12,000 (folha antiga); total a acertar'],
      ['acerto_laura', 'Laura → Bruno', '', 'Bruno', 'Laura', 2041, true, 'Greece trip €784 · Activobank credit €860 · PT credit, repairs, Volito + dinner €237 · Luís weekend + toll €160']
    ],
    Movimentos: [
      ['seed-acerto-20260330', '2026-03', '2026-03-30', 'Laura', 'ARrev', 'acerto_laura', 170, 'acerto', '', '', 'importado da tab Settlements', false, '2026-12-07T00:00:00Z']
    ],
    Compra: [
      ['Bruno', 'Poupanças', 17400, '', ''],
      ['Bruno', 'CCaib (poupança mensal)', 10640, '', 'Jul–Out 2026'],
      ['Laura', 'Poupanças', 500, '', ''],
      ['Laura', 'Presente Luis Antonio', 2900, '', ''],
      ['Laura', 'CCaib (poupança mensal)', 2600, '', 'Ago–Set 2026'],
      ['Laura', 'Contribuição extra', 1000, '2026-07-02', ''],
      ['Laura', 'Contribuição extra', 1800, '2026-07-06', ''],
      ['Laura', 'Contribuição extra', 330, '2026-07-16', ''],
      ['Externo', 'Luiza (irmã da Laura)', 17000, '', 'valor da folha antiga; total indicado €32k, a confirmar'],
      ['Externo', 'Ana Lúcia (tia da Laura)', 12000, '', 'valor da folha antiga; total indicado €32k, a confirmar'],
      ['Custo', 'Solicitor', 500, '2026-06-30', ''],
      ['Custo', 'Hunter Estate Agent', 10000, '2026-07-01', ''],
      ['Custo', 'Advogado BRZ', 111, '2026-07-30', ''],
      ['Custo', 'Survey', 736.77, '2026-07-31', '']
    ]
  };

  // Rows → objects, the same shape the backend returns in `state`.
  function seedState() {
    const toObj = (tab, rows) => rows.map(r => {
      const o = {};
      HEADERS[tab].forEach((h, i) => { o[h] = r[i] === undefined ? '' : r[i]; });
      return o;
    });
    return {
      config: toObj('Config', SEED.Config), despesas: toObj('Despesas', SEED.Despesas),
      pockets: toObj('Pockets', SEED.Pockets), dividas: toObj('Dividas', SEED.Dividas),
      movimentos: toObj('Movimentos', SEED.Movimentos), compra: toObj('Compra', SEED.Compra)
    };
  }

  return {
    MES, MES_LONGO, ACCOUNTS, PEOPLE, HEADERS, SEED,
    r2, num, bool, cfg, monthly, joint, personal, streams, parcels, refFor, movs, monthItems, monthList,
    defaultMonth, fund, debt, mortgage, person, destName, history, newId, seedState,
    monthOf, addMonths, mesLongo, mesChip, diaCurto
  };
});
