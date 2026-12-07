// Checks the v2 budget maths and the month/parcel logic against the plan agreed in Dec 2026.
const assert = require('node:assert/strict');
const C = require('../v2/core.js');

let n = 0;
const ok = msg => { n++; console.log('ok  ' + msg); };
const S = () => C.seedState();

{
  const j = C.joint(S());
  assert.equal(j.total, 4420.92);
  assert.equal(j.cashback, -49.71);
  assert.deepEqual(j.share, { Bruno: 2210.46, Laura: 2210.46 });
  assert.equal(j.direct.Laura, 285.67, 'Puma + life insurance come from Laura’s account');
  assert.equal(j.byConta.PTSB, 2481.39, 'mortgage + fee + home insurance − cashback');
  ok('joint account: €4,420.92 net, €2,210.46 each, €2,481.39 goes to PTSB');
}
{
  const s = S();
  assert.equal(C.personal(s, 'Bruno').total, 560.12);
  assert.equal(C.personal(s, 'Laura').total, 593.98, 'MBA counts €268 a month');
  const b = C.person(s, 'Bruno'), l = C.person(s, 'Laura');
  assert.equal(b.sobra, 2279.42);
  assert.equal(l.sobra, 795.56);
  ok('Bruno keeps €2,279.42 and Laura about €795.56 for the new pockets');
}
{
  const st = C.streams(S());
  const by = Object.fromEntries(st.map(x => [x.key, x]));
  assert.equal(by['bruno-cc'].valor, 2210.46);
  assert.equal(by['bruno-bd'].valor, 560.12);
  assert.equal(by['laura-cc'].valor, 1924.79);
  assert.equal(by['laura-ar'].valor, 879.65);
  assert.equal(by['conjunta-pt'].valor, 2481.39);
  assert.equal(st.length, 5, 'pockets with €0 a month are not in the Guia');
  ok('monthly transfers: Bruno 2, Laura 2 (in two parcels), joint → PTSB 1');
}
{
  const s = S();
  const items = C.monthItems(s, '2026-12');
  const laura = items.filter(i => i.stream === 'laura-cc');
  assert.deepEqual(laura.map(i => i.valor), [962.40, 962.39]);
  assert.deepEqual(laura.map(i => i.ref), ['CC DEZ26 L1/2', 'CC DEZ26 L2/2']);
  assert.equal(items.find(i => i.stream === 'bruno-cc').ref, 'CC DEZ26 B');
  assert.equal(items.find(i => i.stream === 'conjunta-pt').ref, 'PT DEZ26');
  assert.equal(C.parcels({ key: 'x', valor: 0.05, parcelas: 2, code: 'X' }, '2027-01').map(p => p.valor).join(), '0.03,0.02');
  ok('parcels add up to the cent and carry a reference with month and parcel number');
}
{
  const s = S();
  const p = C.monthItems(s, '2026-12').find(i => i.ref === 'CC DEZ26 L1/2');
  // Made on 28 November, but it pays December: the month comes from the parcel.
  s.movimentos.push({ id: 'm1', mes: '2026-12', data: '2026-11-28', quem: 'Laura', de: 'ARaib', para: 'CCrev', valor: 962.4, tipo: 'transferencia', ref: p.ref, parcela: p.id, anulado: false });
  const dec = C.monthItems(s, '2026-12');
  assert.equal(dec.find(i => i.id === p.id).mov.data, '2026-11-28');
  assert.equal(C.monthItems(s, '2026-11').filter(i => i.mov).length, 0, 'nothing leaks into November');
  const list = C.monthList(s, '2026-12-07');
  assert.deepEqual(list.map(m => m.mes), ['2026-12', '2027-01']);
  assert.equal(list[0].done, 1);
  assert.equal(C.defaultMonth(s, '2026-12-07'), '2026-12');
  ok('a transfer made on 28 Nov for December is counted in December only');
}
{
  const s = S();
  C.monthItems(s, '2026-12').forEach((i, x) => s.movimentos.push({ id: 'd' + x, mes: '2026-12', data: '2026-11-27', quem: i.quem, de: i.de, para: i.para, valor: i.valor, tipo: 'transferencia', parcela: i.id, anulado: false }));
  assert.equal(C.defaultMonth(s, '2026-12-07'), '2027-01', 'December complete → Guia opens on January');
  s.movimentos[1].anulado = true;
  assert.equal(C.defaultMonth(s, '2026-12-07'), '2026-12', 'an undone tick reopens December');
  ok('the Guia opens on the oldest month with something left to do');
}
{
  const s = S();
  s.config.find(c => c.chave === 'split_bruno').valor = 58;
  const items = C.monthItems(s, '2026-12');
  s.movimentos.push({ id: 'o', mes: '2026-12', data: '2026-12-01', quem: 'Bruno', de: 'BDaib', para: 'CCrev', valor: 2210.46, tipo: 'transferencia', parcela: '2026-12|bruno-cc|9/9', anulado: false });
  const after = C.monthItems(s, '2026-12');
  assert.equal(after.length, items.length + 1);
  assert.ok(after.find(i => i.orphan && i.mov.id === 'o'));
  ok('a tick for a parcel the plan no longer has stays visible as done');
}
{
  const s = S();
  s.pockets.find(p => p.id === 'brazil').mensal_bruno = 400;
  s.pockets.find(p => p.id === 'brazil').mensal_laura = 300;
  const items = C.monthItems(s, '2027-01');
  assert.deepEqual(items.filter(i => i.para === 'brazil').map(i => i.ref), ['BR JAN27 B', 'BR JAN27 L1/2', 'BR JAN27 L2/2']);
  s.movimentos.push(
    { id: 'b1', mes: '2027-01', data: '2027-01-02', quem: 'Bruno', de: 'BDaib', para: 'brazil', valor: 400, tipo: 'transferencia', anulado: false },
    { id: 'b2', mes: '2027-01', data: '2027-01-09', quem: 'Laura', de: 'ARaib', para: 'brazil', valor: 150, tipo: 'transferencia', anulado: false },
    { id: 'b3', mes: '2027-01', data: '2027-01-20', quem: 'Bruno', de: 'brazil', para: 'brazil_luiza', valor: 500, tipo: 'pagamento', anulado: false }
  );
  const f = C.fund(s, 'brazil');
  assert.deepEqual(f, { saldo: 50, saida: 500, contrib: { Bruno: 400, Laura: 150 } });
  const luiza = s.dividas.find(d => d.id === 'brazil_luiza');
  assert.equal(C.debt(s, luiza).known, false, 'total still to be agreed');
  luiza.total = 17000;
  assert.deepEqual([C.debt(s, luiza).pago, C.debt(s, luiza).falta], [500, 16500]);
  assert.equal(C.person(s, 'Bruno').sobra, 1879.42);
  ok('Brazil credit: contributions per person, payments per creditor, balance left');
}
{
  const s = S();
  const d = C.debt(s, s.dividas.find(x => x.id === 'acerto_laura'));
  assert.deepEqual([d.total, d.pago, d.falta], [2041, 170, 1871]);
  ok('Laura → Bruno: €1,871 still open');
}
{
  const s = S();
  assert.equal(C.mortgage(s, '2026-12-07').saldo, 540000);
  const m = C.mortgage(s, '2029-11-26');
  assert.equal(m.pagas, 36);
  assert.ok(Math.abs(m.saldo - 508811.69) < 60, 'matches the PTSB schedule after 3 years: ' + m.saldo);
  assert.equal(m.fimFixo, '2029-11');
  ok('mortgage balance follows the ESIS schedule; fixed rate ends Nov 2029');
}
{
  assert.equal(C.addMonths('2026-12', 1), '2027-01');
  assert.equal(C.addMonths('2027-01', -1), '2026-12');
  assert.equal(C.mesChip('2027-01'), 'JAN 27');
  assert.equal(C.diaCurto('2026-11-28'), '28 nov');
  assert.equal(C.num('1.234,5'.replace('.', '')), 1234.5);
  ok('month helpers');
}
console.log(`PASS core: ${n} groups`);
