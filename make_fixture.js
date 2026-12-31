// Gera fixture para comparação JS × Python (D10.1): sequências adaptativas completas, com o estado do motor a cada tentativa.
'use strict';
const fs = require('fs');
const { QuestPlus, psi } = require('./quest_plus.js');

function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const configs = [
  { name: 'LANDOLT4_gauss', cfg: { gamma: 0.25, lambda: 0.02, prior: { type: 'gaussian', mu: 0.10, sd: 0.15, truncate: 0.5 }, firstStimulus: 0.20 }, truth: [0.08, 0.07], seed: 1 },
  { name: 'SLOAN10_gauss',  cfg: { gamma: 0.10, lambda: 0.02, prior: { type: 'gaussian', mu: -0.05, sd: 0.15, truncate: 0.5 }, firstStimulus: 0.05 }, truth: [-0.02, 0.12], seed: 2 },
  { name: 'SLOAN26_flat',   cfg: { gamma: 1 / 26, lambda: 0.02, prior: { type: 'flat' } }, truth: [0.20, 0.05], seed: 3 },
  { name: 'LANDOLT4_flat_lapse0.01', cfg: { gamma: 0.25, lambda: 0.01, prior: { type: 'flat' } }, truth: [0.00, 0.09], seed: 4 },
  { name: 'HOTV4_gauss_offcentre', cfg: { gamma: 0.25, lambda: 0.04, prior: { type: 'gaussian', mu: 0.30, sd: 0.15, truncate: 0.5 }, firstStimulus: 0.40 }, truth: [0.02, 0.15], seed: 5 },
];

const out = [];
for (const c of configs) {
  const rng = mulberry32(c.seed), q = new QuestPlus(c.cfg), steps = [];
  for (let t = 0; t < 60; t++) {
    const E = Array.from(q.expectedEntropies());
    const x = q.next();
    const correct = rng() < psi(x, c.truth[0], c.truth[1], c.cfg.gamma, c.cfg.lambda);
    // esc em ~10% dos erros: não muda o posterior (Esc = erro), só confirma o tratamento
    q.update(x, correct, { esc: !correct && rng() < 0.1 });
    const e = q.estimates(), ci = q.alphaCI(0.95), t75 = q.thresholdQ(0.75, 0.95);
    steps.push({
      E, x, correct, post: Array.from(q.post),
      alphaMean: e.alphaMean, bMean: e.bMean, alphaSD: e.alphaSD, ciLow: ci.low, ciHigh: ci.high,
      th75: t75.mean, th75Low: t75.low, th75High: t75.high, thRaw75: q.thresholdRawP(0.75)
    });
  }
  out.push({ name: c.name, cfg: c.cfg, steps });
}
fs.writeFileSync(process.argv[2] || 'fixture_js.json', JSON.stringify(out));
console.log('fixture gravada:', out.length, 'configurações x', out[0].steps.length, 'tentativas');
