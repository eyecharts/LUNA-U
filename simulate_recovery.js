// Simulação de recuperação de parâmetros (D10.2 no nível do motor; C2): viés, cobertura do IC95, nº de tentativas.
// Uso: node simulate_recovery.js [N por cenário] [semente]
'use strict';
const { QuestPlus, psi, logit, qFromP } = require('./quest_plus.js');

function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(rng) { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

const N = +(process.argv[2] || 300), SEED = +(process.argv[3] || 2026);

// sorteia (α, b) da grade segundo o prior do próprio motor (teste de calibração: cobertura deve ser ≈ 95%)
function drawFromPrior(rng, q) {
  let u = rng(), c = 0;
  for (let k = 0; k < q.nP; k++) { c += q.post[k]; if (u <= c) return [q.alphaGrid[Math.floor(k / q.nB)], q.bGrid[k % q.nB]]; }
  return [q.alphaGrid[q.nA - 1], q.bGrid[q.nB - 1]];
}

function runOne(rng, cfg, truth, lamTrue) {
  const q = new QuestPlus(cfg);
  while (!q.stopStatus().stop) {
    const x = q.next();
    q.update(x, rng() < psi(x, truth.a, truth.b, cfg.gamma, lamTrue));
  }
  const e = q.estimates(), ci = q.alphaCI(0.95), t75 = q.thresholdQ(0.75, 0.95), st = q.stopStatus();
  const th75True = truth.a + truth.b * logit(0.75);
  return { n: q.history.length, errA: e.alphaMean - truth.a, cover: truth.a >= ci.low && truth.a <= ci.high,
           errT: t75.mean - th75True, coverT: th75True >= t75.low && th75True <= t75.high, width: ci.width,
           hitMax: st.reason === 'max_trials', notConv: !st.converged, errB: Math.log(e.bMean / truth.b) };
}

function stats(rs) {
  const m = f => rs.reduce((s, r) => s + f(r), 0) / rs.length, sd = (f, mu) => Math.sqrt(rs.reduce((s, r) => s + (f(r) - mu) ** 2, 0) / (rs.length - 1));
  const bias = m(r => r.errA), biasT = m(r => r.errT);
  const sorted = rs.map(r => r.n).sort((a, b) => a - b);
  return {
    n_trials_mean: m(r => r.n), n_trials_p10: sorted[Math.floor(0.1 * rs.length)], n_trials_p90: sorted[Math.floor(0.9 * rs.length)],
    pct_max_trials: 100 * m(r => r.hitMax ? 1 : 0), pct_not_converged: 100 * m(r => r.notConv ? 1 : 0),
    alpha_bias: bias, alpha_bias_se: sd(r => r.errA, bias) / Math.sqrt(rs.length), alpha_rmse: Math.sqrt(m(r => r.errA ** 2)),
    alpha_cover95: 100 * m(r => r.cover ? 1 : 0), th75_bias: biasT, th75_rmse: Math.sqrt(m(r => r.errT ** 2)),
    th75_cover95: 100 * m(r => r.coverT ? 1 : 0), ci_width_mean: m(r => r.width), logb_bias: m(r => r.errB)
  };
}

const POP = { mu: 0.0, sd: 0.08 };            // C2: variação entre sujeitos DP ≈ 0,08
const G = { four: 0.25, ten: 0.10 };
const priorG = (mu) => ({ type: 'gaussian', mu: mu, sd: 0.15, truncate: 0.5 });

const scenarios = [
  // calibração: verdade sorteada do próprio prior (on-grid) — cobertura ≈ 95% se o motor está certo
  { id: 'S1 calibração (verdade ~ prior do motor), γ=0,25', g: G.four, draw: 'prior', prior: priorG(0.0), first: null },
  { id: 'S1b calibração, γ=0,10', g: G.ten, draw: 'prior', prior: priorG(0.0), first: null },
  // realistas: α ~ N(0; 0,08), b contínuo log-uniforme em [0,03; 0,20] (fora da grade)
  { id: 'S2 prior centrado, firstStimulus μ+0,10, γ=0,25', g: G.four, draw: 'pop', prior: priorG(0.0), first: 0.10 },
  { id: 'S2b prior centrado, γ=0,10', g: G.ten, draw: 'pop', prior: priorG(0.0), first: 0.10 },
  { id: 'S3 prior deslocado +0,10 (erro típico do modelo), γ=0,25', g: G.four, draw: 'pop', prior: priorG(0.10), first: 0.20 },
  { id: 'S3b prior deslocado +0,10, γ=0,10', g: G.ten, draw: 'pop', prior: priorG(0.10), first: 0.20 },
  { id: 'S4 prior plano, γ=0,25', g: G.four, draw: 'pop', prior: { type: 'flat' }, first: null },
  { id: 'S4b prior plano, γ=0,10', g: G.ten, draw: 'pop', prior: { type: 'flat' }, first: null },
  // robustez ao lapso verdadeiro diferente do assumido (0,02)
  { id: 'S5 lapso verdadeiro 0,05 (motor assume 0,02), γ=0,25', g: G.four, draw: 'pop', prior: priorG(0.0), first: 0.10, lamTrue: 0.05 },
  { id: 'S6 lapso verdadeiro 0 (motor assume 0,02), γ=0,25', g: G.four, draw: 'pop', prior: priorG(0.0), first: 0.10, lamTrue: 0.0 },
];

const only = process.argv[4] ? new RegExp(process.argv[4]) : null;
const results = [];
for (const sc of scenarios) {
  if (only && !only.test(sc.id)) continue;
  const rng = mulberry32(SEED + results.length * 7919), t0 = Date.now(), rs = [];
  for (let i = 0; i < N; i++) {
    const cfg = { gamma: sc.g, lambda: 0.02, prior: sc.prior, firstStimulus: sc.first,
                  stop: { minTrials: 20, maxTrials: +(process.env.MAXT || 60), ciWidth: +(process.env.CIW || 0.12) } };
    let truth;
    if (sc.draw === 'prior') truth = (() => { const [a, b] = drawFromPrior(rng, new QuestPlus(cfg)); return { a, b }; })();
    else truth = { a: POP.mu + POP.sd * normal(rng), b: Math.exp(Math.log(0.03) + rng() * (Math.log(0.20) - Math.log(0.03))) };
    rs.push(runOne(rng, cfg, truth, sc.lamTrue == null ? 0.02 : sc.lamTrue));
  }
  const s = stats(rs); s.id = sc.id; s.N = N; s.seconds = (Date.now() - t0) / 1000; results.push(s);
  console.log(`${sc.id}\n   N=${N}  tentativas: média ${s.n_trials_mean.toFixed(1)} [p10 ${s.n_trials_p10}, p90 ${s.n_trials_p90}]  em 60 (não parou por IC): ${s.pct_max_trials.toFixed(1)}%\n` +
    `   α: viés ${s.alpha_bias.toFixed(4)} (±${(1.96 * s.alpha_bias_se).toFixed(4)})  RMSE ${s.alpha_rmse.toFixed(3)}  cobertura IC95 ${s.alpha_cover95.toFixed(1)}%  largura média ${s.ci_width_mean.toFixed(3)}\n` +
    `   Th_q75: viés ${s.th75_bias.toFixed(4)}  RMSE ${s.th75_rmse.toFixed(3)}  cobertura IC95 ${s.th75_cover95.toFixed(1)}%   | viés de log(b̂/b) ${s.logb_bias.toFixed(3)}   (${s.seconds.toFixed(0)} s)`);
}
require('fs').writeFileSync(process.argv[5] || 'recovery_results.json', JSON.stringify(results, null, 1));
