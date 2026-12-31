// Teste do painel (index.html) em navegador sem tela. Precisa do pacote "playwright". Uso: node tools/test_page.js
'use strict';
const path = require('path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  assert.match(await page.textContent('#proto'), /8 famílias, 340 tentativas/);
  // sessão simulada
  await page.click('#sim');
  const rows = await page.$$eval('#tab tbody tr', trs => trs.map(tr => Array.from(tr.cells, c => c.textContent)));
  assert.equal(rows.length, 8); for (const r of rows) assert.equal(r[9], 'completo');
  const st = await page.textContent('#status'); assert.match(st, /maior erro de α̂/);
  const worst = parseFloat(st.match(/famílias ([0-9.]+) logMAR/)[1]); assert.ok(worst < 0.15, 'erro máximo ' + worst);
  // sessão manual: teclado, Esc, Backspace devolve a mesma tentativa
  await page.click('#start');
  const t1 = await page.textContent('#curItem'), s1 = await page.textContent('#curSub');
  await page.keyboard.press('1'); const t2 = await page.textContent('#curItem'), s2 = await page.textContent('#curSub');
  assert.match(s2, /tentativa 2 de 340/);
  await page.keyboard.press('Escape'); await page.keyboard.press('0');
  assert.match(await page.textContent('#curSub'), /tentativa 4 de 340/);
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  assert.equal(await page.textContent('#curItem'), t2); assert.equal(await page.textContent('#curSub'), s2);
  await page.keyboard.press('Backspace');
  assert.equal(await page.textContent('#curItem'), t1); assert.equal(await page.textContent('#curSub'), s1);
  // CSV
  await page.keyboard.press('1'); await page.keyboard.press('Escape');
  const csv = await page.evaluate(() => window.__lunaU.csv()); const lines = csv.trim().split('\n');
  assert.equal(lines.length, 3); assert.match(lines[0], /^trial_global,family_id,item_id/); assert.match(lines[2], /,0,1,/);   // Esc: correct 0, esc 1
  await page.click('#copy'); assert.equal((await page.inputValue('#csvOut')).trim().split('\n').length, 3);
  // sem LEA: 7 famílias, 300 tentativas
  await page.uncheck('#lea'); assert.match(await page.textContent('#proto'), /7 famílias, 300 tentativas/);
  await page.click('#sim'); assert.equal((await page.$$('#tab tbody tr')).length, 7);
  assert.deepEqual(errors, []);
  await browser.close(); console.log('painel OK: simulação, teclado, Esc, Backspace, CSV, sem LEA');
})().catch(e => { console.error(e); process.exit(1); });
