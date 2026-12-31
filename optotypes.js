/*!
 * optotypes.js — desenho dos optotipos em canvas, em tamanho angular real (D3).
 * Um único caminho de desenho vetorial para todas as famílias, centrado pela caixa de tinta.
 *
 *   OptotypeLib.ready()                              → Promise; carrega as fontes embutidas
 *   OptotypeLib.heightPx(logMAR, distM, pxPerMm)     → altura nominal em px CSS: 5′·10^logMAR à distância dada
 *   OptotypeLib.draw(ctx, familyId, itemId, cx, cy, hPx)  → desenha em preto; hPx = altura NOMINAL (5′) em px
 *   OptotypeLib.canDraw(familyId)                    → false para LEA SYMBOLS® (sem autorização, sem desenho)
 *   OptotypeLib.keys(familyId)                       → { tecla física: itemId }
 *
 * Regra de tamanho (A2, item 3): logMAR 0,0 = caixa de 5′. Anel de Landolt: diâmetro externo 5′, traço e fenda 1′.
 * E: grade 5 × 5, barras de 1′. Letras L.U.N.A.: desenhadas com os fatores publicados (corpo = 1,2 × nominal).
 */
(function (root) {
  'use strict';
  var A = root.OptotypeAssets;
  var FONT = { SLOAN10: ['LunaU-Sloan', 1], HOTV4: ['LunaU-Sloan', 1], LUNA10: ['LunaU-LUNA', 1.2], TH4: ['LunaU-Hand', 1 / 0.977] };
  var E_ANGLE = { direita: 0, cima: 90, esquerda: 180, baixo: 270 };
  var LUDIC = { estrela: 'star', 'coração': 'heart', bola: 'ball', peixe: 'fish' };
  var loaded = null;

  function ready() {
    if (loaded) return loaded;
    var defs = [['LunaU-Sloan', A.fonts.SLOAN], ['LunaU-LUNA', A.fonts.LUNA], ['LunaU-Hand', A.fonts.HAND]];
    loaded = Promise.all(defs.map(function (d) {
      var bin = atob(d[1].split(',')[1]), buf = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      return new FontFace(d[0], buf.buffer).load().then(function (f) { document.fonts.add(f); });
    }));
    return loaded;
  }

  /** Altura nominal (5′ · 10^logMAR) em px CSS. */
  function heightPx(logMAR, distM, pxPerMm) {
    var theta = 5 * Math.pow(10, logMAR) / 60 * Math.PI / 180;
    return 2 * distM * 1000 * Math.tan(theta / 2) * pxPerMm;
  }

  function canDraw(fam) { return fam !== 'LEA4'; }

  function drawLandolt(ctx, cx, cy, h, deg) {
    var r = h / 2, s = h / 5;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-deg * Math.PI / 180);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 2 * Math.PI, false); ctx.arc(0, 0, r - s, 0, 2 * Math.PI, true); ctx.fill('evenodd');
    ctx.globalCompositeOperation = 'destination-out';          // fenda de bordas paralelas, largura 1′
    ctx.fillRect(0, -s / 2, r + 1, s);
    ctx.restore();
  }

  function drawE(ctx, cx, cy, h, deg) {
    var u = h / 5;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-deg * Math.PI / 180); ctx.translate(-h / 2, -h / 2);
    ctx.fillRect(0, 0, u, h); ctx.fillRect(0, 0, h, u); ctx.fillRect(0, 2 * u, h, u); ctx.fillRect(0, 4 * u, h, u);
    ctx.restore();
  }

  function drawLudic(ctx, cx, cy, h, name) {
    var k = h / 900, cont = A.ludic[name];
    ctx.beginPath();
    for (var c = 0; c < cont.length; c++) {
      for (var i = 0; i < cont[c].length; i++) {
        var x = cx + (cont[c][i][0] - 500) * k, y = cy - (cont[c][i][1] - 500) * k;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }

  function drawGlyph(ctx, cx, cy, h, fam, ch) {
    var f = FONT[fam];
    ctx.save();
    ctx.font = (h * f[1]) + 'px "' + f[0] + '"'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    var m = ctx.measureText(ch);
    // centra pela caixa de tinta do glifo
    var x0 = cx + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, y0 = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    ctx.fillText(ch, x0, y0);
    ctx.restore();
  }

  /** Desenha o optotipo em preto. Devolve false se a família não tem desenho. */
  function draw(ctx, fam, item, cx, cy, hPx) {
    ctx.fillStyle = '#000';
    if (fam === 'LANDOLT8') drawLandolt(ctx, cx, cy, hPx, parseFloat(item));
    else if (fam === 'E4') drawE(ctx, cx, cy, hPx, E_ANGLE[item]);
    else if (fam === 'LUDIC4') drawLudic(ctx, cx, cy, hPx, LUDIC[item]);
    else if (FONT[fam]) drawGlyph(ctx, cx, cy, hPx, fam, item);
    else return false;
    return true;
  }

  /** Teclas físicas da família: { event.key (minúsculas para letras) : itemId }. */
  function keys(fam, items) {
    var k = {}, i;
    if (fam === 'LANDOLT8') return { '6': '0°', '9': '45°', '8': '90°', '7': '135°', '4': '180°', '1': '225°', '2': '270°', '3': '315°',
                                     arrowright: '0°', arrowup: '90°', arrowleft: '180°', arrowdown: '270°' };
    if (fam === 'E4') return { arrowright: 'direita', arrowup: 'cima', arrowleft: 'esquerda', arrowdown: 'baixo' };
    if (fam === 'LUDIC4') return { q: 'estrela', w: 'coração', x: 'bola', y: 'peixe' };
    if (fam === 'LEA4') return { a: 'maçã', s: 'casa', d: 'círculo', f: 'quadrado' };
    for (i = 0; i < items.length; i++) k[String(items[i]).toLowerCase()] = items[i];   // letras e mãos (A B C D)
    return k;
  }

  /** Para testes: caixa de tinta (px) do optotipo desenhado com altura nominal hPx. */
  function inkBox(fam, item, hPx) {
    var n = Math.ceil(hPx * 2 + 40), c = document.createElement('canvas'); c.width = c.height = n;
    var ctx = c.getContext('2d'); draw(ctx, fam, item, n / 2, n / 2, hPx);
    var d = ctx.getImageData(0, 0, n, n).data, x0 = n, y0 = n, x1 = -1, y1 = -1, ink = 0;
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { var a = d[(y * n + x) * 4 + 3]; if (a > 127) { ink++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    return { w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1 + 1) / 2 - n / 2, cy: (y0 + y1 + 1) / 2 - n / 2, ink: ink };
  }

  root.OptotypeLib = { ready: ready, heightPx: heightPx, draw: draw, canDraw: canDraw, keys: keys, inkBox: inkBox };
}(typeof self !== 'undefined' ? self : this));
