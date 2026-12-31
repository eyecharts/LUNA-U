/*!
 * quest_session.js — Sessão intercalada de tracks QUEST+ (D4, D5, D6.1, D6.2), sem interface.
 * É o mesmo código para o aplicativo HTML e para o simulador (gêmeo digital, C2/D10.2).
 *
 * Protocolo v2 da tese:
 *  - um track QUEST+ por FAMÍLIA, com N fixo = trialsPerItem × nº de itens (sem parada opcional);
 *  - itens em blocos balanceados (cada bloco = uma permutação de todos os itens da família);
 *  - famílias intercaladas, em dois modos: blockSize = 1 (tentativa a tentativa: nunca a mesma família duas vezes
 *    seguidas enquanto houver outra pendente) ou blockSize = B (mini-blocos de B tentativas da mesma família; o app
 *    mostra o aviso da família quando block_start = 1; mini-blocos vizinhos nunca são da mesma família);
 *    sorteio proporcional às tentativas restantes de cada track; nunca o mesmo item duas vezes seguidas no track;
 *  - correção de tamanho por item (fase de confirmação): tamanho renderizado = logMAR nominal + corr[item];
 *  - tentativas de captura (catchRate): grandes, não atualizam o QUEST+;
 *  - Esc = erro; Backspace = undo() devolve a MESMA tentativa (mesma família, item, tamanho), até 10 níveis;
 *  - gerador aleatório com semente e estado restaurável (mulberry32).
 *
 * Uso:
 *   const { QuestSession } = require('./quest_session.js');
 *   const s = new QuestSession({ seed: 123, families: [{ id:'E4', gamma:0.25, items:['up','right','down','left'],
 *                                 trialsPerItem: 15, prior:{type:'gaussian', mu:0.0, sd:0.15} }] });
 *   let t; while ((t = s.next())) { ...mostrar t.item_id em t.logMAR_rendered...; s.respond(acertou, { esc:false }); }
 *   s.undo();            // Backspace
 *   s.trackSummaries();  // linhas de <id>_tracks.csv
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./quest_plus.js'));
  else root.QuestSessionLib = factory(root.QuestPlusLib);
}(typeof self !== 'undefined' ? self : this, function (QP) {
  'use strict';
  var QuestPlus = QP.QuestPlus;

  // ---- gerador com estado de 32 bits (restaurável no desfazer)
  function Rng(seed) { this.s = seed >>> 0; }
  Rng.prototype.next = function () {
    var a = this.s = (this.s + 0x6D2B79F5) >>> 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Rng.prototype.int = function (n) { return Math.floor(this.next() * n); };
  Rng.prototype.shuffle = function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = this.int(i + 1), tmp = a[i]; a[i] = a[j]; a[j] = tmp; }
    return a;
  };

  function QuestSession(cfg) {
    if (!cfg || !cfg.families || !cfg.families.length) throw new Error('families obrigatório');
    this.cfg = cfg;
    this.rng = new Rng(cfg.seed == null ? 1 : cfg.seed);
    this.catchRate = cfg.catchRate || 0;
    this.catchOffset = cfg.catchOffset == null ? 0.4 : cfg.catchOffset;
    this.undoDepth = cfg.undoDepth == null ? 10 : cfg.undoDepth;
    this.blockSize = Math.max(1, cfg.blockSize || 1);   // 1 = tentativa a tentativa; B > 1 = mini-blocos de B tentativas por família
    this.blockLeft = 0;                                 // tentativas restantes do mini-bloco atual
    this.tracks = cfg.families.map(function (f) {
      if (!f.items || !f.items.length) throw new Error('família sem itens: ' + f.id);
      if (new Set(f.items).size !== f.items.length) throw new Error('itens repetidos em ' + f.id);
      var n = f.trialsPerItem * f.items.length;
      var qcfg = Object.assign({}, f.quest || {}, {
        gamma: f.gamma, lambda: f.lambda == null ? 0.02 : f.lambda,
        prior: f.prior || { type: 'flat' }, firstStimulus: f.firstStimulus == null ? null : f.firstStimulus,
        stop: { minTrials: n, maxTrials: n, ciWidth: null }, undoDepth: Math.max(10, cfg.undoDepth || 10)
      });
      return { id: f.id, items: f.items.slice(), corr: f.corr || {}, n: n, q: new QuestPlus(qcfg),
               queue: [], lastItem: null, catchX: (f.prior && f.prior.mu != null ? f.prior.mu : 0.3) + (cfg.catchOffset == null ? 0.4 : cfg.catchOffset) };
    });
    var ids = this.tracks.map(function (t) { return t.id; });
    if (new Set(ids).size !== ids.length) throw new Error('family id repetido');
    this.lastFamily = null;
    this.trialGlobal = 0;       // tentativas válidas respondidas (inclui captura)
    this.pending = null;
    this._undo = [];
    this.log = [];              // tentativas válidas (as desfeitas saem daqui; o app as grava na auditoria)
  }

  QuestSession.prototype._remaining = function (t) { return t.n - t.q.history.length; };

  QuestSession.prototype.finished = function () {
    for (var i = 0; i < this.tracks.length; i++) if (this._remaining(this.tracks[i]) > 0) return false;
    return true;
  };

  QuestSession.prototype._pickTrack = function () {
    var cand = [], tot = 0, i, t;
    for (i = 0; i < this.tracks.length; i++) { t = this.tracks[i]; if (this._remaining(t) > 0 && t.id !== this.lastFamily) { cand.push(t); tot += this._remaining(t); } }
    if (!cand.length) for (i = 0; i < this.tracks.length; i++) { t = this.tracks[i]; if (this._remaining(t) > 0) { cand.push(t); tot += this._remaining(t); } }
    var u = this.rng.next() * tot, c = 0;
    for (i = 0; i < cand.length; i++) { c += this._remaining(cand[i]); if (u < c) return cand[i]; }
    return cand[cand.length - 1];
  };

  QuestSession.prototype._pickItem = function (t) {
    if (!t.queue.length) {
      t.queue = this.rng.shuffle(t.items);
      // nunca o mesmo item duas vezes seguidas no track (fronteira entre blocos)
      if (t.items.length > 1 && t.queue[0] === t.lastItem) { var j = 1 + this.rng.int(t.queue.length - 1), tmp = t.queue[0]; t.queue[0] = t.queue[j]; t.queue[j] = tmp; }
    }
    return t.queue.shift();
  };

  /** Próxima tentativa (idempotente até respond/undo). null quando a sessão terminou. */
  QuestSession.prototype.next = function () {
    if (this.pending) return this.pending;
    if (this.finished()) return null;
    var isCatch = this.catchRate > 0 && this.rng.next() < this.catchRate;
    var cur = this.blockLeft > 0 ? this._track(this.lastFamily) : null, t;
    if (cur && this._remaining(cur) > 0) t = cur;                       // continua o mini-bloco da mesma família
    else { t = this._pickTrack(); this.blockLeft = Math.min(this.blockSize, this._remaining(t)); }
    var item, x, pre = t.q.estimates(), ciw = t.q.alphaCI(0.95).width;
    if (isCatch) { item = t.items[this.rng.int(t.items.length)]; x = Math.min(t.q.stimGrid[t.q.nS - 1], Math.round(t.catchX / 0.02) * 0.02); }
    else { item = this._pickItem(t); x = t.q.next(); }
    var corr = t.corr[item] || 0;
    this.pending = {
      trial_global: this.trialGlobal + 1, family_id: t.id, track_id: t.id, item_id: item,
      trial_in_track: isCatch ? null : t.q.history.length + 1, is_catch: isCatch ? 1 : 0,
      block_start: (this.blockSize > 1 && this.blockLeft === Math.min(this.blockSize, this._remaining(t)) && t.id !== this.lastFamily) ? 1 : 0,
      logMAR_nominal: Math.round(x * 1e6) / 1e6, logMAR_rendered: Math.round((x + corr) * 1e6) / 1e6,
      quest_alpha_pre: pre.alphaMean, quest_b_pre: pre.bMean, quest_ci95_width_pre: ciw
    };
    return this.pending;
  };

  QuestSession.prototype._track = function (id) { for (var i = 0; i < this.tracks.length; i++) if (this.tracks[i].id === id) return this.tracks[i]; return null; };

  /** Registra a resposta da tentativa pendente. Esc: respond(false, {esc:true}). Devolve a linha da tentativa. */
  QuestSession.prototype.respond = function (correct, opts) {
    var p = this.pending; if (!p) throw new Error('sem tentativa pendente: chame next()');
    var t = this._track(p.family_id), esc = !!(opts && opts.esc);
    if (esc) correct = false;
    // estado completo no instante da resposta (filas de TODOS os tracks: um sorteio posterior, se descartado, mexe em outro track)
    this._undo.push({ pending: p, rng: this.rng.s, lastFamily: this.lastFamily, blockLeft: this.blockLeft,
                      queues: this.tracks.map(function (k) { return k.queue.slice(); }), lastItems: this.tracks.map(function (k) { return k.lastItem; }) });
    if (this._undo.length > this.undoDepth) this._undo.shift();
    if (!p.is_catch) { t.q.update(p.logMAR_nominal, !!correct, { esc: esc }); t.lastItem = p.item_id; if (this.blockLeft > 0) this.blockLeft--; }
    this.lastFamily = p.family_id; this.trialGlobal++;
    var row = Object.assign({}, p, { correct: correct ? 1 : 0, esc: esc ? 1 : 0 });
    this.log.push(row); this.pending = null;
    return row;
  };

  /** Backspace: desfaz a última resposta e recoloca a MESMA tentativa como pendente. Devolve a linha desfeita ou null. */
  QuestSession.prototype.undo = function () {
    if (!this._undo.length) return null;
    var u = this._undo.pop(), t = this._track(u.pending.family_id), row = this.log.pop();
    if (!u.pending.is_catch) t.q.undo();
    for (var i = 0; i < this.tracks.length; i++) { this.tracks[i].queue = u.queues[i]; this.tracks[i].lastItem = u.lastItems[i]; }
    // se já havia outra tentativa sorteada e não respondida, ela é descartada: o estado volta ao ponto exato do sorteio
    this.rng.s = u.rng; this.lastFamily = u.lastFamily; this.blockLeft = u.blockLeft; this.trialGlobal--; this.pending = u.pending;
    return row;
  };

  QuestSession.prototype.trackSummaries = function () {
    return this.tracks.map(function (t) { return Object.assign({ family_id: t.id, track_id: t.id }, t.q.summary()); });
  };

  /** Hash do estado da sessão (posteriores, contadores, gerador, filas, tentativa pendente). */
  QuestSession.prototype.stateHash = function () {
    var parts = [this.rng.s, this.lastFamily, this.blockLeft, this.trialGlobal, this.pending ? JSON.stringify(this.pending) : '-'];
    this.tracks.forEach(function (t) { parts.push(t.id, t.q.stateHash(), t.queue.join(','), t.lastItem); });
    var str = parts.join('|'), bytes = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 255;
    return QP.hashBytes(bytes);
  };

  return { QuestSession: QuestSession, Rng: Rng };
}));
