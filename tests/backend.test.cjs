// Runs backend/Code.gs against an in-memory imitation of the BDAR FIN sheet. No network, no live Sheet.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const C = require('../v2/core.js');

let n = 0;
const ok = msg => { n++; console.log('ok  ' + msg); };

function makeSpreadsheet() {
  class Sheet {
    constructor(name) { this.name = name; this.rows = []; this.formats = []; }
    set(r, c, v) {
      while (this.rows.length < r) this.rows.push([]);
      const row = this.rows[r - 1];
      while (row.length < c) row.push('');
      row[c - 1] = v;
    }
    get(r, c) { const row = this.rows[r - 1] || []; return row[c - 1] === undefined ? '' : row[c - 1]; }
    getLastRow() { let k = this.rows.length; while (k > 0 && this.rows[k - 1].every(v => v === '' || v == null)) k--; return k; }
    getLastColumn() { return Math.max(0, ...this.rows.map(r => r.length)); }
    getMaxRows() { return 1000; }
    getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
    getDataRange() { return new Range(this, 1, 1, this.getLastRow(), this.getLastColumn()); }
    appendRow(a) { const r = this.getLastRow() + 1; a.forEach((v, i) => this.set(r, i + 1, v)); }
    setFrozenRows() {}
  }
  class Range {
    constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
    getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.get(this.r + i, this.c + j)); out.push(row); } return out; }
    setValues(v) { v.forEach((row, i) => row.forEach((x, j) => this.sh.set(this.r + i, this.c + j, x))); return this; }
    setValue(v) { this.sh.set(this.r, this.c, v); return this; }
    setNumberFormat(f) { this.sh.formats.push([this.c, f]); return this; }
    setFontWeight() { return this; }
    insertCheckboxes() { return this; }
  }
  const sheets = {};
  return { sheets, getSheetByName: name => sheets[name] || null, insertSheet: name => (sheets[name] = new Sheet(name)) };
}

function load(opts = {}) {
  const ss = opts.ss || makeSpreadsheet();
  const ctx = {
    SpreadsheetApp: { openById: id => { assert.equal(id, '1IbZ8fsbxSQVY7k9psS3gTrgo6O-IhUhKELUX8-51UMM'); return ss; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => (opts.noPassword ? null : 'segredo') }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !opts.locked, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ body: s, setMimeType() { return this; } }) },
    Utilities: {
      formatDate: (d, tz, f) => {
        const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString();
        if (f === 'yyyy-MM') return iso.slice(0, 7);
        if (f === 'yyyy-MM-dd') return iso.slice(0, 10);
        return iso.slice(0, 19);
      }
    },
    Logger: { log: () => {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'backend', 'Code.gs'), 'utf8'), ctx);
  const post = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ password: 'segredo' }, body)) } }).body);
  return { ctx, ss, post };
}

const mov = (o = {}) => Object.assign({
  id: 'mov-1', mes: '2026-12', data: '2026-11-28', quem: 'Laura', de: 'ARaib', para: 'CCrev', valor: 962.4,
  tipo: 'transferencia', ref: 'CC DEZ26 L1/2', parcela: '2026-12|laura-cc|1/2', notas: ''
}, o);

{
  const { ctx } = load();
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.HEADERS)), C.HEADERS);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.SEED)), C.SEED);
  ok('backend tabs and seed are the same as the app’s (run tools/sync-backend-seed.cjs after changes)');
}
{
  const ss = makeSpreadsheet();
  const old = ss.insertSheet('Joint');
  old.set(1, 1, 'Expense'); old.set(2, 1, 'Rent'); old.set(2, 2, 2300);
  const before = JSON.stringify(old.rows);
  const { ctx } = load({ ss });
  assert.match(ctx.setup(), /Config, Despesas, Pockets, Dividas, Movimentos, Compra/);
  assert.equal(JSON.stringify(ss.sheets.Joint.rows), before, 'old tabs untouched');
  ss.sheets.Despesas.set(9, 5, 999); // a manual edit in the Sheet
  assert.match(ctx.setup(), /Nada a criar/);
  assert.equal(ss.sheets.Despesas.get(9, 5), 999, 'running setup again never overwrites');
  assert.ok(ss.sheets.Movimentos.formats.some(([c, f]) => c === 2 && f === '@'), 'mes column is plain text');
  ok('setup() creates the six v2 tabs once and leaves the old tabs alone');
}
{
  const { ctx, post } = load();
  ctx.setup();
  assert.deepEqual(post({ password: 'errada', action: 'state' }), { ok: false, error: 'auth' });
  assert.match(load({ noPassword: true }).post({ action: 'state' }).error, /PASSWORD/);
  const st = post({ action: 'state' });
  assert.equal(st.ok, true);
  assert.deepEqual(st.data, C.seedState());
  assert.equal(C.joint(st.data).total, 4420.92);
  ok('state needs the password and returns the agreed plan');
}
{
  const { ctx, ss, post } = load();
  ctx.setup();
  let r = post({ action: 'addMov', mov: mov() });
  assert.equal(r.ok, true);
  assert.equal(r.data.movimentos.length, 2);
  const saved = r.data.movimentos[1];
  assert.deepEqual([saved.mes, saved.data, saved.parcela, saved.anulado], ['2026-12', '2026-11-28', '2026-12|laura-cc|1/2', false]);
  r = post({ action: 'addMov', mov: mov() });
  assert.equal(r.ok, true);
  assert.equal(r.data.movimentos.length, 2, 'a retried request is not written twice');
  r = post({ action: 'addMov', mov: mov({ valor: 900 }) });
  assert.match(r.error, /valores diferentes/);
  r = post({ action: 'addMov', mov: mov({ id: 'mov-2' }) });
  assert.match(r.error, /já está marcada como feita \(CC DEZ26 L1\/2\)/);
  r = post({ action: 'undoMov', id: 'mov-1' });
  assert.equal(r.data.movimentos[1].anulado, true);
  r = post({ action: 'addMov', mov: mov({ id: 'mov-2', data: '2026-12-01' }) });
  assert.equal(r.ok, true, 'after undo the parcel can be ticked again');
  assert.equal(ss.sheets.Movimentos.getLastRow(), 4);
  ok('ticks are idempotent, a parcel is ticked once, undo keeps the history');
}
{
  const { ctx, post } = load();
  ctx.setup();
  const bad = [
    [{ notas: '=IMPORTXML("x")' }, /não pode começar/],
    [{ mes: '2026-13' }, /AAAA-MM/],
    [{ data: '2026-02-30' }, /data real/],
    [{ valor: 0 }, /maior que 0/],
    [{ valor: '962' }, /maior que 0/],
    [{ quem: 'Outro' }, /quem/],
    [{ tipo: 'roubo' }, /tipo/],
    [{ parcela: '2026-12|x|1' }, /parcela/],
    [{ para: 'conta com espaço' }, /para/]
  ];
  bad.forEach(([o, re], i) => assert.match(post({ action: 'addMov', mov: mov(Object.assign({ id: 'bad-' + i }, o)) }).error, re));
  assert.equal(post({ action: 'state' }).data.movimentos.length, 1, 'nothing was written');
  ok('invalid movements are refused before anything is written');
}
{
  const { ctx, post } = load();
  ctx.setup();
  let r = post({ action: 'setActive', id: 'c_holidays', value: true });
  assert.equal(r.data.despesas.find(d => d.id === 'c_holidays').ativo, true);
  assert.equal(C.joint(r.data).total, 4670.92);
  r = post({ action: 'setConfig', key: 'split_bruno', value: 58 });
  assert.equal(C.joint(r.data).share.Bruno, Math.round(4670.92 * 0.58 * 100) / 100);
  assert.match(post({ action: 'setConfig', key: 'rendimento_bruno', value: 1 }).error, /só se muda na folha/);
  assert.match(post({ action: 'setConfig', key: 'split_bruno', value: 120 }).error, /0 a 100/);
  assert.match(post({ action: 'setActive', id: 'nao_existe', value: true }).error, /não encontrada/);
  assert.match(load({ locked: true }).post({ action: 'setActive', id: 'c_tv', value: false }).error, /ocupada/);
  ok('switching a line on or off and changing the split write one cell');
}
{
  const { ctx, ss, post } = load();
  ctx.setup();
  ss.sheets.Movimentos.appendRow(['legacy-1', new Date(2026, 11, 1), new Date(2026, 10, 27), 'Bruno', 'BDaib', 'CCrev', 2210.46, 'transferencia', '', '', '', false, '']);
  const m = post({ action: 'state' }).data.movimentos.find(x => x.id === 'legacy-1');
  assert.deepEqual([m.mes, m.data], ['2026-12', '2026-11-27']);
  ok('dates the Sheet converted on its own come back as text');
}
console.log(`PASS backend: ${n} groups. In-memory sheet only; no network.`);
