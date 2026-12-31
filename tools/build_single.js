// Gera um único arquivo HTML com os scripts embutidos (para enviar por mensagem e abrir sem internet).
// Uso: node tools/build_single.js [saida.html]
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'); let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const f of ['quest_plus.js', 'quest_session.js', 'optotype_assets.js', 'optotypes.js']) {
  const js = fs.readFileSync(path.join(root, f), 'utf8'), tag = `<script src="${f}"></script>`;
  if (!html.includes(tag)) throw new Error('script não encontrado: ' + f);
  if (js.includes('</script')) throw new Error('</script dentro de ' + f);
  html = html.replace(tag, () => '<script>\n' + js + '\n</script>');
}
const out = process.argv[2] || path.join(root, 'LUNA-U_teste_arquivo_unico.html');
fs.writeFileSync(out, html); console.log(out, html.length, 'bytes');
