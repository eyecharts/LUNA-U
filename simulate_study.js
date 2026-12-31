// simulate_study.js — Gêmeo digital do ESTUDO inteiro (C2): sujeitos virtuais fazem a sessão real (quest_session.js + quest_plus.js).
// Gera as tentativas de R réplicas do estudo; a análise (fatores, TOST, poder) é feita por analyze_study.py.
//
// Uso: node simulate_study.js --out sim/deriv --reps 50 --start 0 --S 60 --k 20 [--seed 2026] [--sigmaV 0.04] [--corr corr.json] [--block 8]
//   --corr: JSON {"<rep>": {"<family>": [corr por item em logMAR]}} = tamanhos corrigidos (fase de confirmação).
//
// TUDO AQUI É SIMULAÇÃO. Os valores "verdadeiros" abaixo são hipóteses de planejamento, não medidas.
'use strict';
const fs = require('fs');
const path = require('path');
const { QuestSession, Rng } = require('./quest_session.js');

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i < 0 ? def : process.argv[i + 1]; };
const OUT = arg('out', 'sim/deriv'), REPS = +arg('reps', 2), START = +arg('start', 0), S = +arg('S', 60), K = +arg('k', 20);
const SEED = +arg('seed', 2026), SIGMA_V = +arg('sigmaV', 0.04), BLOCK = +arg('block', 8);
const KMAP = arg('kmap', null) ? Object.fromEntries(arg('kmap').split(',').map(p => p.split(':').map(Number))) : null;   // ex.: 4:20,8:10,10:10
const CORR = arg('corr', null) ? JSON.parse(fs.readFileSync(arg('corr'), 'utf8')) : null;

// ---- "verdade" do planejamento (famílias descritas só pela estrutura: nº de itens e γ)
function normal(r) { let u = 0; while (u === 0) u = r.next(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r.next()); }
function buildTruth() {
  const r = new Rng(777);
  const fam = [
    { id: 'REF8', nItems: 8, gamma: 0.125, dAlpha: 0.00, b: 0.10 },   // âncora (8 orientações)
    { id: 'L10a', nItems: 10, gamma: 0.10, dAlpha: -0.03, b: 0.10 },
    { id: 'L10b', nItems: 10, gamma: 0.10, dAlpha: -0.01, b: 0.10 },
    { id: 'S4a', nItems: 4, gamma: 0.25, dAlpha: -0.08, b: 0.09 },
    { id: 'S4b', nItems: 4, gamma: 0.25, dAlpha: -0.06, b: 0.11 },
    { id: 'S4c', nItems: 4, gamma: 0.25, dAlpha: -0.10, b: 0.12 },   // inclinação 20% mais rasa que a âncora
    { id: 'S4d', nItems: 4, gamma: 0.25, dAlpha: 0.04, b: 0.10 },
    { id: 'S4e', nItems: 4, gamma: 0.25, dAlpha: -0.05, b: 0.08 },   // inclinação 20% mais íngreme
  ];
  for (const f of fam) {
    let w = Array.from({ length: f.nItems }, () => 0.03 * normal(r)); const m = w.reduce((a, b) => a + b, 0) / w.length;
    f.w = w.map(v => Math.round((v - m) * 1e4) / 1e4);                 // deslocamento por item, soma zero, DP ≈ 0,03 logMAR
    f.priorErr = Math.round(0.10 * normal(r) * 100) / 100;             // erro do prior (paciente virtual ≈ 0,1 logMAR)
  }
  return { muRef: 0.0, sdSubject: 0.08, sdSubjFam: SIGMA_V, sdLogSlope: 0.20, lapseMax: 0.04, lambdaAssumed: 0.02, families: fam };
}
const TRUTH = buildTruth();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'truth.json'), JSON.stringify(Object.assign({ S, K, KMAP, SEED, BLOCK }, TRUTH), null, 1));

const sig = z => 1 / (1 + Math.exp(-z));
const t0 = Date.now();
for (let rep = START; rep < START + REPS; rep++) {
  const pop = new Rng((SEED * 100003 + rep * 7919 + 13) >>> 0);
  const fams = TRUTH.families, F = fams.length;
  const data = fams.map(() => ({ s: [], i: [], x: [], y: [] })), theta = [], slope = [], lapse = [];
  const corr = CORR ? CORR[String(rep)] : null;
  for (let s = 0; s < S; s++) {
    const u = TRUTH.sdSubject * normal(pop), lam = TRUTH.lapseMax * pop.next();
    const th = [], bs = [];
    for (let f = 0; f < F; f++) { th.push(TRUTH.muRef + fams[f].dAlpha + u + TRUTH.sdSubjFam * normal(pop)); bs.push(fams[f].b * Math.exp(TRUTH.sdLogSlope * normal(pop))); }
    theta.push(th.map(v => Math.round(v * 1e5) / 1e5)); slope.push(bs.map(v => Math.round(v * 1e5) / 1e5)); lapse.push(lam);
    const session = new QuestSession({
      seed: (SEED * 31 + rep * 1009 + s * 17 + 5) >>> 0, blockSize: BLOCK,
      families: fams.map((f, fi) => {
        const mu = Math.round((TRUTH.muRef + f.dAlpha + f.priorErr) / 0.02) * 0.02;   // prior do modelo, com erro (C1)
        const c = {}; if (corr && corr[f.id]) corr[f.id].forEach((v, j) => { c['i' + j] = v; });
        return { id: f.id, gamma: f.gamma, lambda: TRUTH.lambdaAssumed, items: f.w.map((_, j) => 'i' + j), trialsPerItem: KMAP ? KMAP[f.nItems] : K,
                 prior: { type: 'gaussian', mu: mu, sd: 0.15, truncate: 0.5 }, firstStimulus: mu + 0.10, corr: c };
      })
    });
    const idx = {}; fams.forEach((f, fi) => { idx[f.id] = fi; });
    let t;
    while ((t = session.next())) {
      const fi = idx[t.family_id], f = fams[fi], it = +t.item_id.slice(1);
      const p = f.gamma + (1 - f.gamma - lam) * sig((t.logMAR_rendered - th[fi] - f.w[it]) / bs[fi]);
      const y = pop.next() < p ? 1 : 0;
      session.respond(!!y);
      const d = data[fi]; d.s.push(s); d.i.push(it); d.x.push(Math.round(t.logMAR_nominal * 50)); d.y.push(y);   // x em passos de 0,02
    }
  }
  fs.writeFileSync(path.join(OUT, 'rep_' + String(rep).padStart(4, '0') + '.json'), JSON.stringify({ rep, S, K, data, theta, slope, lapse }));
  if ((rep - START) % 5 === 0) console.log(`rep ${rep} ok  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
console.log('fim', OUT, 'reps', START, '..', START + REPS - 1, ((Date.now() - t0) / 1000).toFixed(0) + ' s');
