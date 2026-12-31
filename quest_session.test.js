// Testes da sessão intercalada — rodar com:  node --test quest_session.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { QuestSession, Rng } = require('./quest_session.js');
const { QuestPlus, psi } = require('./quest_plus.js');

const FAMS = (k) => [
  { id: 'LANDOLT8', gamma: 0.125, items: ['0', '45', '90', '135', '180', '225', '270', '315'], trialsPerItem: k, prior: { type: 'gaussian', mu: 0.0, sd: 0.15 }, firstStimulus: 0.1 },
  { id: 'SLOAN10', gamma: 0.10, items: 'CDHKNORSVZ'.split(''), trialsPerItem: k, prior: { type: 'gaussian', mu: 0.0, sd: 0.15 }, firstStimulus: 0.1 },
  { id: 'E4', gamma: 0.25, items: ['up', 'right', 'down', 'left'], trialsPerItem: k, prior: { type: 'gaussian', mu: -0.05, sd: 0.15 }, firstStimulus: 0.05 },
  { id: 'SYM4', gamma: 0.25, items: ['a', 'b', 'c', 'd'], trialsPerItem: k, prior: { type: 'gaussian', mu: -0.05, sd: 0.15 }, corr: { a: 0.04, b: -0.02 } },
];
function runAll(s, rng, alpha) {
  let t; const rows = [];
  while ((t = s.next())) rows.push(s.respond(rng.next() < psi(t.logMAR_nominal, alpha, 0.1, 0.25, 0.02)));
  return rows;
}

test('Rng: determinístico, uniforme em [0,1), estado restaurável', () => {
  const a = new Rng(42), b = new Rng(42); let m = 0;
  for (let i = 0; i < 5000; i++) { const x = a.next(); assert.equal(x, b.next()); assert.ok(x >= 0 && x < 1); m += x; }
  assert.ok(Math.abs(m / 5000 - 0.5) < 0.02);
  const st = a.s, x1 = a.next(); a.s = st; assert.equal(a.next(), x1);
});

test('N fixo por track = k × nº de itens; cada item exatamente k vezes; parada fixed_n', () => {
  const s = new QuestSession({ seed: 7, families: FAMS(5) }), rows = runAll(s, new Rng(1), 0.0);
  assert.equal(rows.length, 5 * (8 + 10 + 4 + 4));
  const cnt = {};
  for (const r of rows) cnt[r.family_id + '/' + r.item_id] = (cnt[r.family_id + '/' + r.item_id] || 0) + 1;
  assert.equal(Object.keys(cnt).length, 26);
  for (const k in cnt) assert.equal(cnt[k], 5, k);
  for (const tr of s.trackSummaries()) { assert.equal(tr.stop_reason, 'fixed_n'); assert.equal(tr.converged, true); }
  assert.equal(s.next(), null); assert.ok(s.finished());
});

test('intercalação tentativa a tentativa: sem família repetida enquanto houver outra; sem item repetido no track', () => {
  const s = new QuestSession({ seed: 11, families: FAMS(6) }), rows = runAll(s, new Rng(2), 0.0);
  const left = { LANDOLT8: 48, SLOAN10: 60, E4: 24, SYM4: 24 }; let rep = 0, forced = 0;
  const lastItem = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (i > 0 && rows[i - 1].family_id === r.family_id) {
      const others = Object.keys(left).filter(f => f !== r.family_id && left[f] > 0).length;
      if (others > 0) rep++; else forced++;
    }
    assert.notEqual(lastItem[r.family_id], r.item_id, 'item repetido em sequência no track');
    lastItem[r.family_id] = r.item_id; left[r.family_id]--;
  }
  assert.equal(rep, 0);
  assert.ok(forced < 12, 'repetições forçadas no fim: ' + forced);
});

test('mini-blocos: blocos de B tentativas da mesma família, vizinhos de famílias diferentes, block_start marcado', () => {
  const B = 8, s = new QuestSession({ seed: 5, blockSize: B, families: FAMS(8) }), rows = runAll(s, new Rng(3), 0.0);
  assert.equal(rows.length, 8 * 26);
  const runs = []; let cur = null;
  for (const r of rows) { if (!cur || cur.f !== r.family_id) { cur = { f: r.family_id, n: 0, start: r.block_start }; runs.push(cur); } cur.n++; }
  const tot = { LANDOLT8: 64, SLOAN10: 80, E4: 32, SYM4: 32 };
  for (let i = 0; i < runs.length - 1; i++) { assert.equal(runs[i].n % B === 0 || runs[i].n < B, true); assert.equal(runs[i].start, i === 0 ? 1 : 1, 'block_start no início do bloco ' + i); }
  const sum = {}; for (const r of runs) sum[r.f] = (sum[r.f] || 0) + r.n;
  assert.deepEqual(sum, tot);
  assert.ok(runs.filter(r => r.n === B).length >= runs.length - 4, 'quase todos os blocos têm B tentativas');
  // cada família aparece espalhada pela sessão (não é teste separado): no mínimo 3 blocos por família
  const nb = {}; for (const r of runs) nb[r.f] = (nb[r.f] || 0) + 1;
  for (const f in nb) assert.ok(nb[f] >= 3, f + ' em ' + nb[f] + ' blocos');
});

test('correção por item: renderizado = nominal + corr; QUEST+ recebe o nominal', () => {
  const s = new QuestSession({ seed: 3, families: [FAMS(4)[3]] });
  let t; while ((t = s.next())) {
    const c = { a: 0.04, b: -0.02 }[t.item_id] || 0;
    assert.ok(Math.abs(t.logMAR_rendered - t.logMAR_nominal - c) < 1e-9);
    s.respond(true);
  }
  const q = s.tracks[0].q; for (const h of q.history) assert.ok(Math.abs(Math.round(h.x / 0.02) * 0.02 - h.x) < 1e-9);
});

test('determinismo: mesma semente e mesmas respostas → mesma sessão; semente diferente → ordem diferente', () => {
  const mk = (seed) => { const s = new QuestSession({ seed, families: FAMS(4) }); return runAll(s, new Rng(9), 0.02).map(r => r.family_id + r.item_id + r.logMAR_nominal + r.correct).join('|'); };
  assert.equal(mk(1), mk(1)); assert.notEqual(mk(1), mk(2));
});

for (const B of [1, 6]) {
  test(`D10.3 (sessão, blockSize=${B}): k respostas + k Backspace → hash idêntico e mesma tentativa; refazer dá a mesma sequência`, () => {
    const mk = () => new QuestSession({ seed: 21, blockSize: B, catchRate: 0.1, families: FAMS(4) });
    const s = mk(), r = new Rng(4);
    for (let i = 0; i < 17; i++) { const t = s.next(); s.respond(r.next() < 0.7); }
    const p0 = JSON.stringify(s.next()), h0 = s.stateHash();
    for (const k of [1, 4, 10]) {
      const shown = [], ans = [];
      for (let i = 0; i < k; i++) { shown.push(JSON.stringify(s.next())); const a = i % 3 !== 0; ans.push(a); s.respond(a, { esc: i % 5 === 4 }); }
      s.next();                                      // já sorteou a seguinte: o desfazer tem de descartá-la
      for (let i = 0; i < k; i++) { s.undo(); assert.equal(JSON.stringify(s.next()), shown[k - 1 - i]); }
      assert.equal(s.stateHash(), h0); assert.equal(JSON.stringify(s.next()), p0);
      // refazer com as mesmas respostas reproduz exatamente as mesmas tentativas
      for (let i = 0; i < k; i++) { assert.equal(JSON.stringify(s.next()), shown[i]); s.respond(ans[i], { esc: i % 5 === 4 }); }
      for (let i = 0; i < k; i++) s.undo();
      assert.equal(s.stateHash(), h0);
    }
    assert.equal(s.log.length, 17);
  });
}

test('Backspace: antes da 1ª tentativa é ignorado; profundidade máxima 10', () => {
  const s = new QuestSession({ seed: 2, families: FAMS(4) });
  assert.equal(s.undo(), null);
  for (let i = 0; i < 15; i++) { s.next(); s.respond(true); }
  let n = 0; while (s.undo()) n++;
  assert.equal(n, 10); assert.equal(s.log.length, 5);
});

test('Esc conta como erro; captura não atualiza o QUEST+ e é marcada', () => {
  const s = new QuestSession({ seed: 8, catchRate: 0.3, families: [FAMS(5)[2]] });
  let t, nCatch = 0; const h = [];
  while ((t = s.next())) {
    const before = s.tracks[0].q.stateHash();
    const row = s.respond(true, { esc: !t.is_catch && t.trial_in_track === 3 });
    if (t.is_catch) { nCatch++; assert.equal(s.tracks[0].q.stateHash(), before); assert.ok(t.logMAR_nominal >= 0.3); }
    h.push(row);
  }
  assert.ok(nCatch > 0);
  const esc = h.filter(r => r.esc === 1); assert.equal(esc.length, 1); assert.equal(esc[0].correct, 0);
  assert.equal(s.trackSummaries()[0].n_trials, 20); assert.equal(s.trackSummaries()[0].n_esc, 1);
});

test('track da sessão = QuestPlus isolado com as mesmas respostas (a intercalação não altera a inferência)', () => {
  const fams = FAMS(5), s = new QuestSession({ seed: 13, families: fams }), rows = runAll(s, new Rng(6), 0.03);
  for (const tr of s.tracks) {
    const f = fams.find(x => x.id === tr.id), n = f.items.length * 5;
    const q = new QuestPlus({ gamma: f.gamma, lambda: 0.02, prior: f.prior, firstStimulus: f.firstStimulus == null ? null : f.firstStimulus, stop: { minTrials: n, maxTrials: n, ciWidth: null } });
    for (const r of rows.filter(x => x.family_id === tr.id)) { assert.ok(Math.abs(q.next() - r.logMAR_nominal) < 1e-9); q.update(r.logMAR_nominal, !!r.correct); }
    assert.equal(q.stateHash(), tr.q.stateHash());
  }
});
