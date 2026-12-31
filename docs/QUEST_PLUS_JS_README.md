# Motor QUEST+ em JavaScript (Parte D6) — como usar e o que foi verificado

Data: 2026-12-08; atualizado em 2026-12-31. Versão do motor: 1.1.0 (acrescenta o modo de N fixo, `stop: { minTrials: N, maxTrials: N, ciWidth: null }`, e o módulo de sessão `quest_session.js`; ver `SIMULACAO_ESTUDO_v2.md`). Testes: 33/33.

## Arquivos
- `quest_plus.js` — o motor (sem dependências; Node e navegador; global `QuestPlusLib` no navegador).
- `quest_plus.test.js` — 21 testes unitários. Rodar: `node --test quest_plus.test.js`.
- `make_fixture.js` + `ref_questplus.py` — D10.1: referência independente em numpy. Rodar: `node make_fixture.js fixture_js.json && python3 ref_questplus.py fixture_js.json`.
- `simulate_recovery.js` — D10.2 no nível do motor / C2. Rodar: `node simulate_recovery.js 1000 2026` (variáveis `MAXT` e `CIW` mudam a regra de parada).

## API (um objeto = um track)
```js
const { QuestPlus } = require('./quest_plus.js');
const q = new QuestPlus({ gamma: 0.25, lambda: 0.02,
  prior: { type: 'gaussian', mu: muPrior, sd: 0.15, truncate: 0.5 },   // ou { type: 'flat' }
  firstStimulus: muPrior + 0.10 });                                    // C1
const x = q.next();                 // logMAR a apresentar; idempotente até update/undo
q.update(x, correct);               // Esc: q.update(x, false, { esc: true })  (Esc = erro)
q.undo();                           // Backspace: desfaz e q.next() devolve o MESMO estímulo (até 10 níveis)
q.stopStatus();                     // { stop, reason: 'ci_width'|'max_trials', converged, width }
q.estimates();                      // antes da tentativa: quest_alpha_pre, quest_b_pre
q.alphaCI(0.95);                    // quest_ci95_width_pre = .width
q.summary();                        // campos de <id>_tracks.csv (D8)
q.getState() / q.setState(s)        // retomar sessão (JSON, ida e volta exata)
q.stateHash()                       // hash do estado (teste de desfazer, D10.3)
QuestPlus.fromHistory(cfg, hist)    // reconstrução bit a bit a partir das tentativas
```
Tentativas-isca e de captura (D6.2) não devem ser enviadas a `update()`.

## Decisões de implementação (onde a especificação deixava aberto)
- Estimativa pontual: média posterior de α e de b. `Th_q = α̂ + b̂·ln(q/(1−q))` é exatamente a média posterior do limiar.
- Intervalos de credibilidade: cada ponto da grade vira uma caixa uniforme de largura = passo de α (0,02); quantis exatos da mistura. Com isso a largura nunca é zero e é consistente com a grade.
- Empate na entropia esperada (tolerância 1e-12): escolhe o estímulo mais próximo da média posterior de α. O motor não usa gerador aleatório, portanto é determinístico.
- Prior de b: pesos iguais sobre a grade D6 {0,03 … 0,22}, que é log-uniforme. Observação: C1 diz 0,03–0,20 e D6 usa grade até 0,22; segui a grade de D6.
- `firstStimulus` só vale na 1ª tentativa (C1: μ_prior + 0,10); depois é entropia pura, sem "empurrões".

## Verificação
- 21/21 testes unitários: ψ e Th_q; grades; prior; Bayes sequencial = em lote (1e-12); entropia esperada = cálculo direto por força bruta e o estímulo escolhido é o mínimo; desfazer (k respostas + k Backspace → hash idêntico, posterior igual bit a bit, mesmo estímulo); profundidade 10; retomada por JSON; erro em posterior degenerado preserva o estado.
- D10.1: 5 configurações × 60 tentativas comparadas com a referência em Python (rota numérica diferente: log-verossimilhança, entropia por normalização direta). Maior diferença: posterior 1,5e-15; entropia esperada 2,5e-14; IC 1,9e-14. Os 297 estímulos escolhidos são mínimos da entropia esperada da referência. Critério era 1e-9. Atenção: a referência foi escrita por mim a partir de D6; **não** é o pacote `questplus` do PyPI (que não aceita esta ψ logística em logMAR).
- D10.2 (nível do motor, N = 1000 por cenário, observadores simulados, α ~ N(0; 0,08), b contínuo 0,03–0,20, λ verdadeiro = 0,02):
  - Calibração (verdade sorteada do próprio prior): cobertura do IC95 de α = 95,7% (γ 0,25) e 95,5% (γ 0,10). Confirma que o motor está correto.
  - Viés de α: |viés| ≤ 0,006 logMAR em todos os cenários com λ correto (prior centrado, deslocado em +0,10, plano), γ = 0,25 e 0,10. Cobertura do IC95 de α entre 95,2% e 96,8%. RMSE de α ≈ 0,035–0,045.
  - Lapso errado: λ verdadeiro 0,05 (motor 0,02) → viés de α +0,010 e de Th_q75 +0,025, cobertura de Th_q75 90,7%; λ verdadeiro 0 → viés de α −0,009.
  - O critério de D10.2 (viés < 0,01, cobertura ≈ 95%) vale para α com λ correto. Ainda falta o teste de ponta a ponta com o aplicativo HTML (eventos de teclado), que depende do app.

## Resultado que exige decisão: a regra de parada padrão de D6 quase não é atingida
Com mínimo 20, máximo 60 e largura do IC95 de α ≤ 0,12:
- γ = 0,25 (4 alternativas): média de 53 tentativas; 62–65% dos tracks chegam a 60 sem atingir a largura; largura média 0,17.
- γ = 0,10 (10 alternativas): média de 47 tentativas; 47–53% chegam a 60 sem atingir; largura média 0,15.
- Subir o máximo para 100: média 76 (γ 0,25) e 63 (γ 0,10) tentativas; ainda 35–48% sem atingir; RMSE de α cai de ≈ 0,041 para 0,035. Máximo 150: RMSE 0,032, ainda 21–34% sem atingir.
- Conclusão para C2/E5: com 60 tentativas por track de família, o erro típico de α é ≈ 0,04 logMAR e a largura do IC95 ≈ 0,15–0,17; a meta 0,12 exige mais tentativas do que o limite de 60. Opções: relaxar a largura (≈ 0,17–0,18), subir o máximo (sessão mais longa), ou manter 60 e deixar a precisão para a análise hierárquica (E3) e para o número de sujeitos. A escolha deve entrar no pré-registro (E8).
