// Teste do aplicativo (index.html) em navegador sem tela. Precisa do pacote "playwright". Uso: node tools/test_page.js [captura.png]
'use strict';
const path = require('path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);
(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } }); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  assert.match(await page.textContent('#proto'), /7 famílias, 300 tentativas/);

  // ---- geometria (D3, D10.5): mesma altura nominal em todas as famílias; fatores L.U.N.A.; centragem
  const g = await page.evaluate(async () => {
    await OptotypeLib.ready(); const O = OptotypeLib, H = 100, out = { h0: O.heightPx(0, 4, 3.78), h3: O.heightPx(0.3, 4, 3.78) };
    const fam = { SLOAN10: 'CDHKNORSVZ'.split(''), HOTV4: 'HOTV'.split(''), LUNA10: 'UVZAXNOEPR'.split(''), LANDOLT8: ['0°', '45°', '90°', '135°', '180°', '225°', '270°', '315°'],
      E4: ['direita', 'cima', 'esquerda', 'baixo'], TH4: ['A', 'B', 'C', 'D'], LUDIC4: ['estrela', 'coração', 'bola', 'peixe'] };
    out.box = {}; for (const f in fam) { out.box[f] = {}; for (const it of fam[f]) out.box[f][it] = O.inkBox(f, it, H); }
    // fenda do anel: aberta do lado certo
    const probe = (deg) => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); O.draw(x, 'LANDOLT8', deg + '°', 100, 100, 100);
      const a = (dx, dy) => x.getImageData(100 + dx, 100 + dy, 1, 1).data[3]; return { right: a(40, 0), up: a(0, -40), left: a(-40, 0), down: a(0, 40), ur: a(28, -28) }; };
    out.gap = { 0: probe(0), 90: probe(90), 180: probe(180), 270: probe(270), 45: probe(45) };
    // E: lado aberto
    const pe = (it) => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); O.draw(x, 'E4', it, 100, 100, 100);
      const a = (dx, dy) => x.getImageData(100 + dx, 100 + dy, 1, 1).data[3]; return { right: a(40, 20), left: a(-40, 20), up: a(20, -40), down: a(20, 40) }; };
    out.e = { direita: pe('direita'), cima: pe('cima'), esquerda: pe('esquerda'), baixo: pe('baixo') };
    return out;
  });
  near(g.h0, 2 * 4000 * Math.tan((5 / 60) * Math.PI / 180 / 2) * 3.78, 1e-9, 'altura de 0,0 logMAR a 4 m');
  near(g.h3 / g.h0, Math.pow(10, 0.3), 1e-4, 'razão de 0,3 logMAR');
  for (const f of ['SLOAN10', 'HOTV4', 'LANDOLT8', 'E4', 'TH4']) for (const it in g.box[f]) {
    const b = g.box[f][it]; near(b.h, 100, 2, `${f} ${it} altura`); near(Math.max(b.w, b.h), 100, 2, `${f} ${it} caixa`); near(b.cx, 0, 1.5, `${f} ${it} centro x`); near(b.cy, 0, 1.5, `${f} ${it} centro y`);
  }
  const LUNA = { U: 1.00, V: 1.05, Z: 1.07, A: 1.13, X: 1.13, N: 1.14, O: 1.15, E: 1.17, P: 1.17, R: 1.20 };
  for (const l in LUNA) near(g.box.LUNA10[l].h, 100 * LUNA[l], 2, `L.U.N.A. ${l} com fator publicado`);
  const LUD = { estrela: 856, 'coração': 734, bola: 900, peixe: 748 };
  for (const s in LUD) { near(g.box.LUDIC4[s].h, 100 * LUD[s] / 900, 2, `Ludic ${s} altura`); near(g.box.LUDIC4[s].w, 100, 2, `Ludic ${s} largura`); }
  assert.ok(g.gap[0].right < 30 && g.gap[0].left > 200 && g.gap[0].up > 200, 'fenda 0° à direita');
  assert.ok(g.gap[90].up < 30 && g.gap[90].down > 200, 'fenda 90° em cima');
  assert.ok(g.gap[180].left < 30 && g.gap[180].right > 200, 'fenda 180° à esquerda');
  assert.ok(g.gap[270].down < 30 && g.gap[270].up > 200, 'fenda 270° embaixo');
  assert.ok(g.gap[45].ur < 30 && g.gap[45].right > 200, 'fenda 45° em cima à direita');
  assert.ok(g.e.direita.right < 30 && g.e.direita.left > 200, 'E aberto à direita'); assert.ok(g.e.cima.up < 30 && g.e.cima.down > 200, 'E aberto em cima');
  assert.ok(g.e.esquerda.left < 30 && g.e.esquerda.right > 200, 'E aberto à esquerda'); assert.ok(g.e.baixo.down < 30 && g.e.baixo.up > 200, 'E aberto embaixo');

  // ---- teste: optotipo isolado em área grande; teclado; Esc; Backspace devolve a MESMA tentativa
  await page.fill('#dist', '4'); await page.fill('#ppm', '3.78');
  await page.click('#start');
  const ready = () => page.waitForFunction(() => window.__lunaU.cur && !window.__lunaU.locked, null, { timeout: 5000 });
  const state = () => page.evaluate(() => { const c = window.__lunaU.cur, cv = document.getElementById('cv'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const i = (y * cv.width + x) * 4; if (d[i] < 128 && d[i + 3] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    const a = document.getElementById('area').getBoundingClientRect();
    return { fam: c.t.family_id, item: c.t.item_id, n: c.t.trial_global, x: c.t.logMAR_rendered, h: c.h, pos: c.pos, ink: { w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2 }, area: { w: a.width, h: a.height }, cv: { w: cv.width, h: cv.height } }; });
  const keyFor = (s) => page.evaluate(([f, it]) => { const fams = { LANDOLT8: 1 }; const m = OptotypeLib.keys(f, [it]); for (const k in m) if (m[k] === it) return k; return null; }, [s.fam, s.item]);
  const press = async (k) => page.keyboard.press(k.length === 1 ? k : k.replace('arrow', 'Arrow').replace(/Arrow(.)/, (m, c) => 'Arrow' + c.toUpperCase()));
  await ready(); const s1 = await state();
  assert.equal(s1.n, 1); assert.ok(s1.area.h > 500 && s1.area.w > 1000, 'área grande'); 
  near(Math.max(s1.ink.w, s1.ink.h), s1.h * (s1.fam === 'LUNA10' ? 1.2 : 1), s1.h * 0.25 + 2, 'tamanho desenhado na tela');
  near(s1.ink.cx, s1.area.w / 2 + s1.pos.dx, s1.h * 0.2 + 2, 'posição x (um só optotipo, isolado)'); near(s1.ink.cy, s1.area.h / 2 + s1.pos.dy, s1.h * 0.2 + 2, 'posição y');
  assert.ok(Math.abs(s1.pos.dx) <= 60 && Math.abs(s1.pos.dy) <= 60);
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
  await press(await keyFor(s1)); await ready(); const s2 = await state(); assert.equal(s2.n, 2);
  await page.waitForTimeout(170); await page.keyboard.press('Escape'); await ready(); const s3 = await state(); assert.equal(s3.n, 3);
  await page.waitForTimeout(170); await page.keyboard.press('Backspace'); await ready(); const s2b = await state();
  assert.deepEqual([s2b.n, s2b.fam, s2b.item, s2b.x, s2b.pos], [s2.n, s2.fam, s2.item, s2.x, s2.pos]);
  await page.waitForTimeout(170); await page.keyboard.press('Backspace'); await ready(); const s1b = await state();
  assert.deepEqual([s1b.n, s1b.fam, s1b.item, s1b.x, s1b.pos, s1b.ink], [s1.n, s1.fam, s1.item, s1.x, s1.pos, s1.ink]);
  // ---- teclado virtual: botão certo = acerto; botão errado = erro; "Não viu" = Esc
  await page.waitForTimeout(170); await page.click(`#keys button[data-item="${s1b.item}"]`); await ready(); const t2 = await state();
  const wrong = await page.$$eval('#keys button[data-item]', (bs, it) => bs.map(b => b.dataset.item).find(x => x !== it), t2.item);
  await page.waitForTimeout(170); await page.click(`#keys button[data-item="${wrong}"]`); await ready();
  await page.waitForTimeout(170); await page.click('#kEsc'); await ready();
  const csv = (await page.evaluate(() => window.__lunaU.csv())).trim().split('\n'); const hd = csv[0].split(',');
  assert.equal(csv.length, 4); const col = (r, c) => csv[r].split(',')[hd.indexOf(c)];
  assert.equal(col(1, 'correct'), '1'); assert.equal(col(1, 'answer_item'), s1b.item); assert.equal(col(2, 'correct'), '0'); assert.equal(col(2, 'answer_item'), wrong);
  assert.equal(col(3, 'esc'), '1'); assert.equal(col(3, 'answer_item'), 'ESC'); assert.ok(+col(1, 'rendered_px_height') > 0 && +col(1, 'rt_ms') >= 0);
  // ---- todas as famílias aparecem e todas desenham algo (percorre a sessão inteira com respostas certas)
  const seen = {}; let guard = 0;
  while (guard++ < 400) {
    const done = await page.evaluate(() => window.__lunaU.session.finished()); if (done) break;
    const btn = await page.$('#msgBtn'); if (btn && await btn.isVisible()) { await btn.click(); }
    await ready(); const s = await state(); assert.ok(s.ink.w > 2 && s.ink.h > 2, `tinta na tela: ${s.fam} ${s.item}`); seen[s.fam] = (seen[s.fam] || 0) + 1;
    await page.evaluate(() => { window.__t0 = performance.now(); }); await page.waitForTimeout(155); await press(await keyFor(s));
  }
  assert.deepEqual(Object.keys(seen).sort(), ['E4', 'HOTV4', 'LANDOLT8', 'LUDIC4', 'LUNA10', 'SLOAN10', 'TH4']);
  await page.click('#msgBtn'); assert.ok(await page.isHidden('#ov'));
  const rows = await page.$$eval('#tab tbody tr', trs => trs.map(tr => Array.from(tr.cells, c => c.textContent)));
  assert.equal(rows.length, 7); for (const r of rows) assert.equal(r[9], 'completo');
  // ---- simulação
  await page.click('#sim'); assert.match(await page.textContent('#status'), /maior erro de α̂/);
  assert.deepEqual(errors, []);
  await browser.close(); console.log('aplicativo OK: geometria, fenda e E, fatores L.U.N.A., optotipo isolado, teclado físico e virtual, Esc, Backspace, CSV, 7 famílias, simulação');
})().catch(e => { console.error(e); process.exit(1); });
