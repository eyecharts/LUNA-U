// Testes do motor QUEST+ — rodar com:  node --test quest_plus.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { QuestPlus, psi, logit, qFromP, thresholdQ, mixtureQuantile } = require('./quest_plus.js');

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} |${a} - ${b}| = ${Math.abs(a - b)} > ${tol}`);

// observador simulado (resposta Bernoulli com ψ verdadeira)
function respond(rng, x, a, b, g, l) { return rng() < psi(x, a, b, g, l); }

// ---------------------------------------------------------------- 1. função psicométrica
test('ψ: assíntotas γ e 1−λ; ponto α vale γ + (1−γ−λ)/2', () => {
  close(psi(-50, 0.1, 0.1, 0.25, 0.02), 0.25, 1e-12);
  close(psi(+50, 0.1, 0.1, 0.25, 0.02), 0.98, 1e-12);
  close(psi(0.1, 0.1, 0.1, 0.25, 0.02), 0.25 + 0.73 / 2, 1e-15);
  assert.ok(Number.isFinite(psi(-1e6, 0, 0.03, 0.1, 0.02)));
});

test('Th_q: ψ(Th_q) = γ + (1−γ−λ)·q', () => {
  for (const [g, l] of [[0.25, 0.02], [0.1, 0.02], [0.038, 0.02]]) {
    for (const q of [0.5, 0.75, 0.9]) {
      const th = thresholdQ(0.13, 0.067, q);
      close(psi(th, 0.13, 0.067, g, l), g + (1 - g - l) * q, 1e-12);
    }
  }
});

test('q* de p bruto = 0,75: ψ(Th_raw) = 0,75', () => {
  for (const g of [0.25, 0.1, 0.038]) {
    const q = qFromP(0.75, g, 0.02), th = thresholdQ(0.2, 0.1, q);
    close(psi(th, 0.2, 0.1, g, 0.02), 0.75, 1e-12);
  }
});

// ---------------------------------------------------------------- 2. grades e prior
test('grades da seção D6: α 81 pontos, b 6 pontos, estímulos 76', () => {
  const q = new QuestPlus();
  assert.equal(q.nA, 81); assert.equal(q.nB, 6); assert.equal(q.nS, 76);
  close(q.alphaGrid[0], -0.6, 1e-12); close(q.alphaGrid[80], 1.0, 1e-12);
  close(q.stimGrid[0], -0.5, 1e-12); close(q.stimGrid[75], 1.0, 1e-12);
});

test('prior gaussiano truncado em ±0,5 e normalizado; prior de b uniforme', () => {
  const q = new QuestPlus({ prior: { type: 'gaussian', mu: 0.1, sd: 0.15, truncate: 0.5 } });
  close(q.post.reduce((s, v) => s + v, 0), 1, 1e-12);
  const m = q.alphaMarginal();
  for (let i = 0; i < q.nA; i++) {
    const a = q.alphaGrid[i];
    if (Math.abs(a - 0.1) > 0.5 + 1e-9) assert.equal(m[i], 0, 'fora de ±0,5 deve ser 0');
    else assert.ok(m[i] > 0);
  }
  const mb = q.bMarginal();
  for (let i = 1; i < mb.length; i++) close(mb[i], mb[0], 1e-12);
  // forma gaussiana: razão entre dois pontos da marginal
  const ia = Math.round((0.1 + 0.02 + 0.6) / 0.02), ib = Math.round((0.1 + 0.6) / 0.02);
  close(m[ia] / m[ib], Math.exp(-0.5 * (0.02 / 0.15) ** 2), 1e-12);
});

// ---------------------------------------------------------------- 3. Bayes e seleção
test('posterior sequencial = posterior em lote (produto das verossimilhanças)', () => {
  const rng = mulberry32(7), q = new QuestPlus({ gamma: 0.1, prior: { type: 'gaussian', mu: 0.05, sd: 0.15 } });
  const logL = new Float64Array(q.nP);
  const prior = q.post.slice();
  for (let t = 0; t < 40; t++) {
    const x = q.next(), c = respond(rng, x, 0.08, 0.07, 0.1, 0.02);
    const s = q._stimIndex(x);
    for (let k = 0; k < q.nP; k++) logL[k] += Math.log(c ? q.pc[s * q.nP + k] : 1 - q.pc[s * q.nP + k]);
    q.update(x, c);
  }
  let mx = -Infinity; for (let k = 0; k < q.nP; k++) if (prior[k] > 0 && logL[k] > mx) mx = logL[k];
  const batch = new Float64Array(q.nP); let sum = 0;
  for (let k = 0; k < q.nP; k++) { batch[k] = prior[k] * Math.exp(logL[k] - mx); sum += batch[k]; }
  let maxd = 0;
  for (let k = 0; k < q.nP; k++) maxd = Math.max(maxd, Math.abs(batch[k] / sum - q.post[k]));
  assert.ok(maxd < 1e-12, 'diferença máxima ' + maxd);
});

test('next() = argmin da entropia esperada (cálculo direto, por força bruta)', () => {
  const rng = mulberry32(11), q = new QuestPlus({ gamma: 0.25, prior: { type: 'gaussian', mu: 0, sd: 0.15 } });
  const H = p => { let h = 0; for (const v of p) if (v > 0) h -= v * Math.log(v); return h; };
  for (let t = 0; t < 25; t++) {
    const E = new Float64Array(q.nS);
    for (let s = 0; s < q.nS; s++) {
      let p1 = 0; for (let k = 0; k < q.nP; k++) p1 += q.post[k] * q.pc[s * q.nP + k];
      const a = Array.from(q.post, (v, k) => v * q.pc[s * q.nP + k] / p1);
      const b = Array.from(q.post, (v, k) => v * (1 - q.pc[s * q.nP + k]) / (1 - p1));
      E[s] = p1 * H(a) + (1 - p1) * H(b);
    }
    const fast = q.expectedEntropies();
    for (let s = 0; s < q.nS; s++) close(fast[s], E[s], 1e-12, 'entropia esperada s=' + s);
    const emin = Math.min(...E), x = q.next();
    close(E[q._stimIndex(x)], emin, 1e-11, 'o estímulo escolhido não minimiza');
    q.update(x, respond(rng, x, 0.02, 0.08, 0.25, 0.02));
  }
});

test('next() é idempotente até update(); firstStimulus respeitado só na 1ª tentativa', () => {
  const q = new QuestPlus({ prior: { type: 'gaussian', mu: 0.2, sd: 0.15 }, firstStimulus: 0.3 });
  close(q.next(), 0.3, 1e-12); close(q.next(), 0.3, 1e-12);
  q.update(0.3, true);
  const x2 = q.next(); assert.equal(q.next(), x2);
});

test('estímulo fora da grade é rejeitado; fora da grade de passo, arredonda ao mais próximo', () => {
  const q = new QuestPlus();
  assert.throws(() => q.update(1.5, true));
  assert.throws(() => q.update(-0.7, true));
  q.update(0.101, true); close(q.history[0].x, 0.1, 1e-12);
});

// ---------------------------------------------------------------- 4. desfazer (Backspace)
test('D10.3: k respostas + k Backspace → estado idêntico (hash) e mesmo estímulo', () => {
  for (const k of [1, 3, 10]) {
    const rng = mulberry32(100 + k), q = new QuestPlus({ gamma: 0.25, prior: { type: 'gaussian', mu: 0.1, sd: 0.15 } });
    for (let t = 0; t < 8; t++) { const x = q.next(); q.update(x, respond(rng, x, 0.1, 0.1, 0.25, 0.02)); }
    const x0 = q.next(), h0 = q.stateHash(), post0 = q.post.slice();
    const shown = [];
    for (let t = 0; t < k; t++) { const x = q.next(); shown.push(x); q.update(x, t % 2 === 0 ? false : true, { esc: t % 2 === 0 }); }
    for (let t = 0; t < k; t++) {
      const u = q.undo();
      close(u.x, shown[k - 1 - t], 1e-12, 'estímulo desfeito');
      close(q.next(), shown[k - 1 - t], 1e-12, 'reapresentação do mesmo estímulo');
    }
    assert.equal(q.stateHash(), h0);
    assert.deepEqual(Array.from(q.post), Array.from(post0));   // bit a bit
    assert.equal(q.next(), x0);
    assert.equal(q.history.length, 8);
  }
});

test('Backspace: respondeu diferente depois de desfazer → posterior como se a 1ª nunca tivesse existido', () => {
  const a = new QuestPlus({ gamma: 0.25 }), b = new QuestPlus({ gamma: 0.25 });
  a.update(a.next(), true); b.update(b.next(), true);
  const xa = a.next(); a.update(xa, false, { esc: true });   // erro/Esc
  a.undo();                                                   // Backspace
  assert.equal(a.next(), xa);                                 // mesmo estímulo
  a.update(xa, true);                                         // resposta corrigida
  b.update(b.next(), true);
  assert.equal(a.stateHash(), b.stateHash());
  assert.equal(a.history.filter(h => h.esc).length, 0);
});

test('Backspace: nível 0 ignorado; profundidade máxima 10', () => {
  const q = new QuestPlus();
  assert.equal(q.undo(), null);
  for (let t = 0; t < 14; t++) q.update(q.next(), t % 3 !== 0);
  let n = 0; while (q.undo()) n++;
  assert.equal(n, 10); assert.equal(q.history.length, 4);
});

// ---------------------------------------------------------------- 5. estimativas e IC
test('Th_q: média posterior = α̂ + logit(q)·b̂; limiar bruto p75 coerente', () => {
  const rng = mulberry32(5), q = new QuestPlus({ gamma: 0.1, prior: { type: 'flat' } });
  for (let t = 0; t < 30; t++) { const x = q.next(); q.update(x, respond(rng, x, 0.2, 0.1, 0.1, 0.02)); }
  const e = q.estimates();
  for (const p of [0.5, 0.75, 0.9]) close(q.thresholdQ(p).mean, e.alphaMean + logit(p) * e.bMean, 1e-14);
  const qs = qFromP(0.75, 0.1, 0.02);
  close(q.thresholdRawP(0.75), e.alphaMean + logit(qs) * e.bMean, 1e-14);
  assert.ok(Number.isNaN(new QuestPlus({ gamma: 0.25 }).thresholdRawP(0.2)), 'p ≤ γ deve dar NaN');
  const ci = q.thresholdQ(0.75, 0.95); assert.ok(ci.low < ci.mean && ci.mean < ci.high);
});

test('mixtureQuantile: caso analítico (uniforme em [−1,1] com 2 caixas; mediana 0; quartis ±0,5)', () => {
  const v = [-0.5, 0.5], w = [0.5, 0.5], h = 0.5;
  close(mixtureQuantile(v, w, h, 0.5), 0, 1e-9);
  close(mixtureQuantile(v, w, h, 0.25), -0.5, 1e-9);
  close(mixtureQuantile(v, w, h, 0.975), 0.95, 1e-9);
  // massa pontual em 0,3 com h = 0,01: IC95 = 0,3 ± 0,0095
  close(mixtureQuantile([0.3], [1], 0.01, 0.975) - mixtureQuantile([0.3], [1], 0.01, 0.025), 0.019, 1e-9);
});

test('IC95 de α estreita com os dados e contém a verdade na maioria dos casos', () => {
  const rng = mulberry32(21), q = new QuestPlus({ prior: { type: 'flat' } });
  let w0 = q.alphaCI().width;
  for (let t = 0; t < 50; t++) { const x = q.next(); q.update(x, respond(rng, x, 0.15, 0.08, 0.25, 0.02)); }
  const ci = q.alphaCI(); assert.ok(ci.width < w0 / 3, `largura ${ci.width}`);
  assert.ok(ci.low <= 0.15 + 0.05 && ci.high >= 0.15 - 0.05);
});

// ---------------------------------------------------------------- 6. parada
test('regra de parada: n<20 nunca para; n=60 sempre para; "ci_width" quando estreito', () => {
  const rng = mulberry32(33), q = new QuestPlus({ prior: { type: 'gaussian', mu: 0.1, sd: 0.15 }, stop: { minTrials: 20, maxTrials: 60, ciWidth: 0.12 } });
  let stopped = null;
  for (let t = 0; t <= 60; t++) {
    const st = q.stopStatus();
    if (q.history.length < 20) assert.equal(st.stop, false);
    if (st.stop) { stopped = st; break; }
    const x = q.next(); q.update(x, respond(rng, x, 0.1, 0.1, 0.25, 0.02));
  }
  assert.ok(stopped, 'deveria ter parado até 60');
  assert.ok(['ci_width', 'max_trials'].includes(stopped.reason));
  // largura impossível → para só em max_trials
  const r2 = mulberry32(34), q2 = new QuestPlus({ stop: { ciWidth: 1e-6 } });
  while (!q2.stopStatus().stop) { const x = q2.next(); q2.update(x, respond(r2, x, 0.1, 0.1, 0.25, 0.02)); }
  assert.equal(q2.history.length, 60); assert.equal(q2.stopStatus().reason, 'max_trials'); assert.equal(q2.stopStatus().converged, false);
});

test('summary(): campos de tracks.csv, Esc contado como erro', () => {
  const q = new QuestPlus({ gamma: 0.25 });
  q.update(q.next(), true); q.update(q.next(), false, { esc: true }); q.update(q.next(), false);
  const s = q.summary();
  assert.equal(s.n_trials, 3); assert.equal(s.n_esc, 1); assert.equal(s.n_correct, 1);
  for (const k of ['alpha_hat', 'alpha_ci95_low', 'alpha_ci95_high', 'b_hat', 'th_q50', 'th_q75', 'th_q90', 'th_p75_raw', 'converged', 'stop_reason'])
    assert.ok(k in s, 'falta ' + k);
  assert.equal(s.stop_reason, 'running');
});

// ---------------------------------------------------------------- 7. persistência
test('getState → JSON → setState retoma idêntico (hash, próximo estímulo, desfazer)', () => {
  const rng = mulberry32(77), cfg = { gamma: 0.1, prior: { type: 'gaussian', mu: 0.1, sd: 0.15 } };
  const q = new QuestPlus(cfg);
  for (let t = 0; t < 12; t++) { const x = q.next(); q.update(x, respond(rng, x, 0.1, 0.1, 0.1, 0.02), { esc: t === 4 }); }
  q.next();
  const r = new QuestPlus(cfg).setState(JSON.parse(JSON.stringify(q.getState())));
  assert.equal(r.stateHash(), q.stateHash()); assert.equal(r.next(), q.next());
  assert.deepEqual(r.summary(), q.summary());
  r.undo(); q.undo(); assert.equal(r.stateHash(), q.stateHash());
});

test('fromHistory reproduz o posterior bit a bit', () => {
  const rng = mulberry32(78), cfg = { gamma: 0.25 }, q = new QuestPlus(cfg);
  for (let t = 0; t < 30; t++) { const x = q.next(); q.update(x, respond(rng, x, 0.0, 0.1, 0.25, 0.02)); }
  const r = QuestPlus.fromHistory(cfg, q.history);
  assert.equal(r.stateHash(), q.stateHash());
});

test('determinismo: mesma sequência de respostas → mesmos estímulos e hash', () => {
  const run = () => { const rng = mulberry32(5), q = new QuestPlus({ gamma: 0.25 }), xs = [];
    for (let t = 0; t < 30; t++) { const x = q.next(); xs.push(x); q.update(x, respond(rng, x, 0.05, 0.1, 0.25, 0.02)); }
    return [xs, q.stateHash()]; };
  assert.deepEqual(run(), run());
});

test('posterior degenerado lança erro e preserva o estado anterior', () => {
  const q = new QuestPlus({ gamma: 0.25, lambda: 0, prior: { type: 'flat' }, alphaMin: 0, alphaMax: 0, bGrid: [0.0001] });
  // ψ(x=1.0) = 1 exatamente (λ=0): resposta errada tem verossimilhança 0 para todo o posterior
  const h0 = q.stateHash();
  assert.throws(() => q.update(1.0, false), /degenerado/);
  assert.equal(q.stateHash(), h0); assert.equal(q.history.length, 0);
});

test('modo N fixo (stop.ciWidth = null): para exatamente em maxTrials, reason fixed_n', () => {
  const rng = mulberry32(3), q = new QuestPlus({ gamma: 0.25, stop: { minTrials: 30, maxTrials: 30, ciWidth: null } });
  let n = 0; while (!q.stopStatus().stop) { const x = q.next(); q.update(x, respond(rng, x, 0.1, 0.1, 0.25, 0.02)); n++; }
  assert.equal(n, 30); assert.equal(q.stopStatus().reason, 'fixed_n'); assert.equal(q.summary().stop_reason, 'fixed_n');
});
