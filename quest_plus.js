/*!
 * quest_plus.js — Motor QUEST+ 2D (limiar α × inclinação b)
 * Projeto: Doutorado, equalização psicométrica de optotipos. Implementa a Parte D6 (e D5/D8/D10) de
 * INSTRUCOES_EQUALIZACAO_OPTOTIPOS_v2.md.
 *
 * Sem dependências. Funciona em Node (require) e no navegador (<script>, global QuestPlusLib).
 *
 * Modelo (x = logMAR):
 *     ψ(x; α, b) = γ + (1 − γ − λ) · 1 / (1 + exp(−(x − α)/b))
 * Um objeto QuestPlus = um track. Posterior discreto 2D sobre a grade (α × b), Bayes exato,
 * sem "empurrões" heurísticos. Próximo estímulo = o da grade que minimiza a entropia esperada
 * do posterior, calculada exatamente sobre os dois desfechos (acerto/erro).
 *
 * Uso mínimo:
 *     const { QuestPlus } = require('./quest_plus.js');
 *     const q = new QuestPlus({ gamma: 0.25, lambda: 0.02, prior: { type: 'gaussian', mu: 0.1, sd: 0.15 } });
 *     const x = q.next();                 // logMAR a apresentar (idempotente até update/undo)
 *     q.update(x, true);                  // acerto;  Esc = q.update(x, false, { esc: true })
 *     q.undo();                           // Backspace: desfaz a última e reapresenta o MESMO estímulo (q.next())
 *     q.stopStatus();                     // { stop, reason, converged }
 *     q.summary();                        // campos de <id>_tracks.csv (D8)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QuestPlusLib = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.1.0';

  // ---------------------------------------------------------------- utilidades
  function round(v, d) { var k = Math.pow(10, d == null ? 9 : d); return Math.round(v * k) / k; }

  function logit(q) { return Math.log(q / (1 - q)); }

  /** ψ(x; α, b) com γ e λ (função psicométrica da seção D6). */
  function psi(x, alpha, b, gamma, lambda) {
    return gamma + (1 - gamma - lambda) / (1 + Math.exp(-(x - alpha) / b));
  }

  /** q (acerto corrigido pelo chute) correspondente a um p bruto: q = (p − γ)/(1 − γ − λ). */
  function qFromP(p, gamma, lambda) { return (p - gamma) / (1 - gamma - lambda); }

  /** Th_q = α + b·ln(q/(1−q)). */
  function thresholdQ(alpha, b, q) { return alpha + b * logit(q); }

  /** Hash de 53 bits (cyrb53) sobre bytes; devolve string hex de 14 dígitos. */
  function hashBytes(bytes) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < bytes.length; i++) {
      var ch = bytes[i];
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var v = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    var s = v.toString(16);
    while (s.length < 14) s = '0' + s;
    return s;
  }

  /**
   * Quantil de uma mistura de uniformes: cada célula k tem massa w[k] espalhada uniformemente em
   * [v[k]−h, v[k]+h] (a grade representa "caixas" de largura 2h). Resolve CDF(t) = p por bisecção.
   * Com h = passo da grade em α, é o intervalo de credibilidade contínuo consistente com a grade.
   */
  function mixtureQuantile(v, w, h, p) {
    var lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < v.length; i++) if (w[i] > 0) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
    lo -= h; hi += h;
    for (var it = 0; it < 80; it++) {
      var t = 0.5 * (lo + hi), c = 0;
      for (i = 0; i < v.length; i++) {
        if (w[i] <= 0) continue;
        var f = (t - (v[i] - h)) / (2 * h);
        c += w[i] * (f <= 0 ? 0 : f >= 1 ? 1 : f);
      }
      if (c < p) lo = t; else hi = t;
    }
    return 0.5 * (lo + hi);
  }

  // ---------------------------------------------------------------- configuração
  var DEFAULTS = {
    gamma: 0.25,                       // 1/n_alt (família fechada); D2
    lambda: 0.02,                      // lapso fixo; D6
    alphaMin: -0.6, alphaMax: 1.0, alphaStep: 0.02,       // grade de α (logMAR)
    bGrid: [0.03, 0.045, 0.067, 0.10, 0.15, 0.22],        // grade de b (log-uniforme)
    stimMin: -0.5, stimMax: 1.0, stimStep: 0.02,          // estímulos candidatos (logMAR)
    // prior de α: {type:'gaussian', mu, sd, truncate} ou {type:'flat'}.  truncate = ±logMAR em torno de mu (C1: 0,5)
    prior: { type: 'flat' },
    bPrior: null,                      // pesos por ponto de bGrid; null = uniforme sobre a grade (= log-uniforme)
    firstStimulus: null,               // logMAR do 1º estímulo (C1: mu + 0,10); null = regra de entropia
    stop: { minTrials: 20, maxTrials: 60, ciWidth: 0.12, ciLevel: 0.95 },   // D6; ciWidth: null = N fixo (maxTrials)
    undoDepth: 10                      // D5
  };

  function mergeCfg(user) {
    var c = {}, k;
    for (k in DEFAULTS) c[k] = DEFAULTS[k];
    user = user || {};
    for (k in user) c[k] = user[k];
    c.stop = Object.assign({}, DEFAULTS.stop, user.stop || {});
    c.prior = Object.assign({}, user.prior || DEFAULTS.prior);
    return c;
  }

  function makeGrid(a, b, step) {
    var n = Math.round((b - a) / step) + 1, g = new Float64Array(n);
    for (var i = 0; i < n; i++) g[i] = round(a + i * step, 9);
    return g;
  }

  // ---------------------------------------------------------------- QuestPlus
  function QuestPlus(userCfg) {
    var c = this.cfg = mergeCfg(userCfg);
    if (!(c.gamma > 0 && c.gamma < 1)) throw new Error('gamma deve estar em (0,1)');
    if (!(c.lambda >= 0 && c.gamma + c.lambda < 1)) throw new Error('lambda inválido');
    this.gamma = c.gamma; this.lambda = c.lambda;
    this.alphaGrid = makeGrid(c.alphaMin, c.alphaMax, c.alphaStep);
    this.bGrid = Float64Array.from(c.bGrid);
    this.stimGrid = makeGrid(c.stimMin, c.stimMax, c.stimStep);
    this.nA = this.alphaGrid.length; this.nB = this.bGrid.length;
    this.nP = this.nA * this.nB; this.nS = this.stimGrid.length;

    // tabela de verossimilhança P(acerto | estímulo s, parâmetros k), índice s*nP + k, k = ia*nB + ib
    var pc = this.pc = new Float64Array(this.nS * this.nP);
    for (var s = 0; s < this.nS; s++)
      for (var ia = 0; ia < this.nA; ia++)
        for (var ib = 0; ib < this.nB; ib++)
          pc[s * this.nP + ia * this.nB + ib] = psi(this.stimGrid[s], this.alphaGrid[ia], this.bGrid[ib], this.gamma, this.lambda);

    this.post = this._buildPrior();
    this.history = [];      // [{x, s, correct, esc}]
    this._undo = [];
    this._pending = null;   // índice do estímulo já sorteado/apresentado
  }

  QuestPlus.prototype._buildPrior = function () {
    var c = this.cfg, pr = c.prior, nA = this.nA, nB = this.nB, post = new Float64Array(this.nP), ia, ib;
    var wa = new Float64Array(nA), wb = new Float64Array(nB);
    for (ia = 0; ia < nA; ia++) {
      var a = this.alphaGrid[ia];
      if (pr.type === 'gaussian') {
        var tr = pr.truncate == null ? 0.5 : pr.truncate;
        wa[ia] = (Math.abs(a - pr.mu) <= tr + 1e-9) ? Math.exp(-0.5 * Math.pow((a - pr.mu) / pr.sd, 2)) : 0;
      } else if (pr.type === 'flat') wa[ia] = 1;
      else throw new Error('prior.type desconhecido: ' + pr.type);
    }
    for (ib = 0; ib < nB; ib++) wb[ib] = c.bPrior ? c.bPrior[ib] : 1;
    var sum = 0;
    for (ia = 0; ia < nA; ia++) for (ib = 0; ib < nB; ib++) { post[ia * nB + ib] = wa[ia] * wb[ib]; sum += post[ia * nB + ib]; }
    if (!(sum > 0)) throw new Error('prior sem massa dentro da grade');
    for (var k = 0; k < post.length; k++) post[k] /= sum;
    return post;
  };

  QuestPlus.prototype._stimIndex = function (x) {
    var s = Math.round((x - this.stimGrid[0]) / this.cfg.stimStep);
    if (s < 0 || s >= this.nS || Math.abs(this.stimGrid[s] - x) > this.cfg.stimStep / 2 + 1e-9)
      throw new Error('estímulo fora da grade: ' + x);
    return s;
  };

  /** Entropia esperada (nats) do posterior após apresentar cada estímulo da grade. Float64Array(nS). */
  QuestPlus.prototype.expectedEntropies = function () {
    var post = this.post, pc = this.pc, nP = this.nP, nS = this.nS, out = new Float64Array(nS);
    var act = [], k;
    for (k = 0; k < nP; k++) if (post[k] > 0) act.push(k);
    var na = act.length;
    for (var s = 0; s < nS; s++) {
      var base = s * nP, p1 = 0, p0 = 0, sa = 0, sb = 0;
      for (var j = 0; j < na; j++) {
        k = act[j];
        var pk = post[k], l1 = pc[base + k], a = pk * l1, b = pk * (1 - l1);
        p1 += a; p0 += b;
        if (a > 0) sa += a * Math.log(a);
        if (b > 0) sb += b * Math.log(b);
      }
      // E[H] = Σ_r P(r)·H(post|r) = p1·ln p1 + p0·ln p0 − Σ a·ln a − Σ b·ln b
      out[s] = (p1 > 0 ? p1 * Math.log(p1) : 0) + (p0 > 0 ? p0 * Math.log(p0) : 0) - sa - sb;
    }
    return out;
  };

  /** Índice do estímulo de menor entropia esperada. Empate (tolerância 1e-12): o mais próximo da média de α; depois o menor. */
  QuestPlus.prototype._argminEntropy = function () {
    var E = this.expectedEntropies(), emin = Infinity, s;
    for (s = 0; s < this.nS; s++) if (E[s] < emin) emin = E[s];
    var am = this.estimates().alphaMean, best = -1, bd = Infinity;
    for (s = 0; s < this.nS; s++) {
      if (E[s] <= emin + 1e-12) {
        var d = Math.abs(this.stimGrid[s] - am);
        if (d < bd - 1e-12) { bd = d; best = s; }
      }
    }
    return best;
  };

  /** Próximo estímulo (logMAR). Idempotente: devolve o mesmo valor até update() ou undo(). */
  QuestPlus.prototype.next = function () {
    if (this._pending == null) {
      var fs = this.cfg.firstStimulus;
      if (this.history.length === 0 && fs != null) {
        var s0 = Math.round((fs - this.stimGrid[0]) / this.cfg.stimStep);
        this._pending = Math.min(this.nS - 1, Math.max(0, s0));
      } else this._pending = this._argminEntropy();
    }
    return this.stimGrid[this._pending];
  };

  /**
   * Atualização exata por Bayes. Esc = erro: update(x, false, {esc:true}).
   * Tentativas-isca e de captura (D6.2) NÃO devem ser enviadas aqui.
   */
  QuestPlus.prototype.update = function (x, correct, opts) {
    var s = this._stimIndex(x), post = this.post, pc = this.pc, nP = this.nP, base = s * nP, k;
    var snap = { post: post.slice(), s: s };
    var nw = new Float64Array(nP), sum = 0;
    for (k = 0; k < nP; k++) {
      var l = correct ? pc[base + k] : 1 - pc[base + k];
      nw[k] = post[k] * l; sum += nw[k];
    }
    if (!(sum > 0) || !isFinite(sum)) throw new Error('posterior degenerado (massa zero)');
    for (k = 0; k < nP; k++) nw[k] /= sum;
    this._undo.push(snap);
    if (this._undo.length > this.cfg.undoDepth) this._undo.shift();
    this.post = nw;
    this.history.push({ x: this.stimGrid[s], s: s, correct: !!correct, esc: !!(opts && opts.esc) });
    this._pending = null;
    return this;
  };

  /**
   * Backspace (D5): desfaz a última tentativa e fixa o MESMO estímulo como o próximo.
   * Devolve a tentativa desfeita ({x, correct, esc}) ou null se não há o que desfazer.
   */
  QuestPlus.prototype.undo = function () {
    if (!this._undo.length) return null;
    var snap = this._undo.pop(), undone = this.history.pop();
    this.post = snap.post;
    this._pending = snap.s;
    return { x: undone.x, correct: undone.correct, esc: undone.esc };
  };

  // ---------------------------------------------------------------- estimativas
  /** Médias e MAP do posterior (baratas; use antes de cada tentativa para os campos quest_*_pre). */
  QuestPlus.prototype.estimates = function () {
    var post = this.post, nB = this.nB, aM = 0, bM = 0, a2 = 0, mp = -1, ia, ib;
    var best = 0;
    for (ia = 0; ia < this.nA; ia++) for (ib = 0; ib < nB; ib++) {
      var w = post[ia * nB + ib], a = this.alphaGrid[ia];
      aM += w * a; bM += w * this.bGrid[ib]; a2 += w * a * a;
      if (w > mp) { mp = w; best = ia * nB + ib; }
    }
    return {
      alphaMean: aM, alphaSD: Math.sqrt(Math.max(0, a2 - aM * aM)), bMean: bM,
      alphaMAP: this.alphaGrid[Math.floor(best / nB)], bMAP: this.bGrid[best % nB]
    };
  };

  QuestPlus.prototype.alphaMarginal = function () {
    var m = new Float64Array(this.nA);
    for (var ia = 0; ia < this.nA; ia++) for (var ib = 0; ib < this.nB; ib++) m[ia] += this.post[ia * this.nB + ib];
    return m;
  };

  QuestPlus.prototype.bMarginal = function () {
    var m = new Float64Array(this.nB);
    for (var ia = 0; ia < this.nA; ia++) for (var ib = 0; ib < this.nB; ib++) m[ib] += this.post[ia * this.nB + ib];
    return m;
  };

  /** Intervalo de credibilidade (nível, padrão 0,95) da marginal de α. */
  QuestPlus.prototype.alphaCI = function (level) {
    level = level == null ? 0.95 : level;
    var m = this.alphaMarginal(), h = this.cfg.alphaStep / 2, t = (1 - level) / 2;
    var lo = mixtureQuantile(this.alphaGrid, m, h, t), hi = mixtureQuantile(this.alphaGrid, m, h, 1 - t);
    return { low: lo, high: hi, width: hi - lo };
  };

  /** Th_q = α + b·ln(q/(1−q)): média posterior exata (linear em α e b) e IC por mistura 2D. */
  QuestPlus.prototype.thresholdQ = function (q, level) {
    var e = this.estimates(), out = { q: q, mean: e.alphaMean + logit(q) * e.bMean };
    if (level != null) {
      var v = new Float64Array(this.nP), t = (1 - level) / 2, c = logit(q);
      for (var ia = 0; ia < this.nA; ia++) for (var ib = 0; ib < this.nB; ib++) v[ia * this.nB + ib] = this.alphaGrid[ia] + c * this.bGrid[ib];
      var h = this.cfg.alphaStep / 2;
      out.low = mixtureQuantile(v, this.post, h, t); out.high = mixtureQuantile(v, this.post, h, 1 - t);
    }
    return out;
  };

  /** Limiar em p bruto (ex.: 0,75), comparável à Fase I: usa q* = (p − γ)/(1 − γ − λ). NaN se p ≤ γ. */
  QuestPlus.prototype.thresholdRawP = function (p) {
    p = p == null ? 0.75 : p;
    var q = qFromP(p, this.gamma, this.lambda);
    if (!(q > 0 && q < 1)) return NaN;
    return this.thresholdQ(q).mean;
  };

  /**
   * Regra de parada. Dois modos:
   *  - N fixo (stop.ciWidth = null): para em n = maxTrials, reason 'fixed_n'. É o modo do protocolo v2 da tese
   *    (k tentativas por item, sem parada opcional; a precisão vem do modelo hierárquico offline).
   *  - D6 original: n ≥ minTrials e largura do IC95 de α ≤ ciWidth; ou n = maxTrials.
   */
  QuestPlus.prototype.stopStatus = function () {
    var st = this.cfg.stop, n = this.history.length, w = this.alphaCI(st.ciLevel).width;
    if (st.ciWidth == null) {
      if (n >= st.maxTrials) return { stop: true, reason: 'fixed_n', converged: true, width: w };
      return { stop: false, reason: null, converged: false, width: w };
    }
    if (n >= st.minTrials && w <= st.ciWidth) return { stop: true, reason: 'ci_width', converged: true, width: w };
    if (n >= st.maxTrials) return { stop: true, reason: 'max_trials', converged: w <= st.ciWidth, width: w };
    return { stop: false, reason: null, converged: false, width: w };
  };

  /** Campos de <id>_tracks.csv (D8), exceto family_id/track_id (do aplicativo). */
  QuestPlus.prototype.summary = function () {
    var e = this.estimates(), ci = this.alphaCI(0.95), st = this.stopStatus(), n = this.history.length, nEsc = 0, nCorrect = 0;
    for (var i = 0; i < n; i++) { if (this.history[i].esc) nEsc++; if (this.history[i].correct) nCorrect++; }
    return {
      n_trials: n, n_correct: nCorrect, n_esc: nEsc,
      alpha_hat: e.alphaMean, alpha_ci95_low: ci.low, alpha_ci95_high: ci.high, b_hat: e.bMean,
      th_q50: this.thresholdQ(0.5).mean, th_q75: this.thresholdQ(0.75).mean, th_q90: this.thresholdQ(0.9).mean,
      th_p75_raw: this.thresholdRawP(0.75),
      converged: st.converged, stop_reason: st.stop ? st.reason : 'running'
    };
  };

  // ---------------------------------------------------------------- estado, hash, retomada
  /** Hash do estado inferencial (posterior + histórico). Pilha de desfazer e estímulo pendente ficam fora. */
  QuestPlus.prototype.stateHash = function () {
    var pb = new Uint8Array(this.post.buffer, this.post.byteOffset, this.post.byteLength);
    var hb = new Uint8Array(this.history.length * 4);
    for (var i = 0; i < this.history.length; i++) {
      var h = this.history[i];
      hb[4 * i] = h.s & 255; hb[4 * i + 1] = h.s >> 8; hb[4 * i + 2] = h.correct ? 1 : 0; hb[4 * i + 3] = h.esc ? 1 : 0;
    }
    var all = new Uint8Array(pb.length + hb.length);
    all.set(pb, 0); all.set(hb, pb.length);
    return hashBytes(all);
  };

  /** Estado serializável em JSON (localStorage/IndexedDB a cada tentativa; D8). A ida e volta por JSON é exata. */
  QuestPlus.prototype.getState = function () {
    return {
      version: VERSION, post: Array.from(this.post), pending: this._pending,
      history: this.history.map(function (h) { return { x: h.x, s: h.s, correct: h.correct, esc: h.esc }; }),
      undo: this._undo.map(function (u) { return { post: Array.from(u.post), s: u.s }; })
    };
  };

  QuestPlus.prototype.setState = function (st) {
    if (st.post.length !== this.nP) throw new Error('estado incompatível com a grade');
    this.post = Float64Array.from(st.post);
    this._pending = st.pending == null ? null : st.pending;
    this.history = st.history.map(function (h) { return { x: h.x, s: h.s, correct: h.correct, esc: h.esc }; });
    this._undo = st.undo.map(function (u) { return { post: Float64Array.from(u.post), s: u.s }; });
    return this;
  };

  /** Reconstrói um track repetindo o histórico (mesmas operações, mesma ordem: resultado idêntico). */
  QuestPlus.fromHistory = function (cfg, history) {
    var q = new QuestPlus(cfg);
    for (var i = 0; i < history.length; i++) q.update(history[i].x, history[i].correct, { esc: history[i].esc });
    return q;
  };

  return {
    QuestPlus: QuestPlus, psi: psi, logit: logit, qFromP: qFromP, thresholdQ: thresholdQ,
    mixtureQuantile: mixtureQuantile, hashBytes: hashBytes, DEFAULTS: DEFAULTS, VERSION: VERSION
  };
}));
