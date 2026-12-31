# Simulação do estudo inteiro (gêmeo digital) e motor v1.1 — 31/12/2026

Tudo aqui é SIMULAÇÃO de planejamento (C2, E5). Nenhum número é de participante. Sustenta as seções 3.4, 3.7 e 4 do "Projeto de Tese LUNA-U — versão 2".

## O que mudou no programa
- `quest_plus.js` v1.1.0: modo de N fixo (`stop.ciWidth = null` → para em `maxTrials`, `stop_reason = fixed_n`). O resto é igual à v1.0 (posterior 2D, Bayes exato, entropia esperada). Comparação com a referência em Python refeita: iguais até 1e-9 (diferença real ≈ 1e-14).
- `quest_session.js` (novo): sessão com um track QUEST+ por família; itens em blocos balanceados; intercalação tentativa a tentativa (`blockSize = 1`) ou em mini-blocos (`blockSize = B`, com `block_start = 1` para o aviso da família); correção de tamanho por item (`corr`); tentativas de captura; Esc = erro; Backspace (até 10 níveis) com gerador aleatório restaurável.
- Testes: `node --test quest_plus.test.js quest_session.test.js` → 33/33. O teste de desfazer achou e corrigiu um erro real: ao desfazer, a fila de itens de OUTRA família (já sorteada e descartada) não voltava.
- `simulate_study.js`: sujeitos virtuais fazem a sessão real. `analyze_study.py`, `analyze_extend.py`, `analyze_conf.py`: análise.

## Resposta à pergunta "todos os optotipos no mesmo QUEST+?"
- Um QUEST+ POR FAMÍLIA (posterior próprio, γ próprio), todos rodando na MESMA sessão, com a ordem das tentativas misturada. Intercalar sequências adaptativas é prática estabelecida (Treutwein 1995; Leek et al. 1991).
- Custo conhecido da mistura: incerteza sobre qual estímulo vem pode piorar um pouco a sensibilidade em relação a blocos separados, sem mexer na inclinação (Meese & Summers 2012, detecção de contraste; não é estudo de optotipos).
- Proposta: mini-blocos de 8 tentativas por família, com aviso da família, blocos vizinhos de famílias diferentes. O piloto compara mini-blocos × tentativa a tentativa × teste separado.
- Não achei estudo de optotipos que tenha medido esse efeito de mistura entre famílias. É medida do piloto.

## Hipóteses da simulação (não são dados)
8 famílias descritas só pela estrutura: REF8 (8 itens, γ 0,125, âncora), 2 × 10 itens (γ 0,10), 5 × 4 itens (γ 0,25). Diferenças entre famílias de −0,10 a +0,04 logMAR (ilustrativas). Inclinações b de 0,08 a 0,12 (âncora 0,10), × exp(N(0; 0,2)) por sujeito×família. DP entre sujeitos 0,08; sujeito×família 0,04; item 0,03 (DP do Th75 das 10 letras L.U.N.A. na Fase I = 0,035). Lapso verdadeiro U(0; 0,04), assumido 0,02. Prior do QUEST+ com erro N(0; 0,10) por família, DP 0,15. Mini-blocos de 8. 50 réplicas do estudo, 60 sujeitos e 20 tentativas por item em cada (prefixos e junção de réplicas dão os outros desenhos).

## Resultados principais
1. Ajuste com limiar LIVRE por sujeito enviesa a inclinação: com 40 tentativas por família, b̂/b = 0,81 a 0,88 (20 réplicas). Com limiar como efeito aleatório (verossimilhança marginal): 0,98. Conclusão: o modelo tem de ser hierárquico, e 40 tentativas por família é pouco.
2. Desenho escolhido: 80/80/100 tentativas por família (4/8/10 itens) = 20 por item nas famílias de 4 e 10 por item nas de 8 e 10 → 680 tentativas por participante.
3. Com n = 80 na derivação: erro (RMSE) do fator de ligação em Th_q75 = 0,010 logMAR; do fator por item = 0,009.
4. Confirmação em amostra independente, TOST Δ = 0,05 em Th_q75 (com a incerteza das inclinações no erro-padrão): n = 80/80 → poder 99% por família, 92% para as 7 juntas; 60/60 → 92% e 70%; 40/40 → 75% e 22%.
5. Falso "equivalente" com resíduo verdadeiro = Δ: 3% a 7% com a incerteza das inclinações; ≈ 10% sem ela (teste t pareado simples é otimista).
6. Confirmação simulada de verdade (tamanhos corrigidos na renderização, 12 réplicas, 60/60): diferença família−âncora de 0,059 → 0,018 logMAR (RMS); entre itens de 0,026 → 0,015; TOST aprovado em 92% dos testes.
7. Inclinação: 20% de diferença de b em relação à âncora deixa 0,022 logMAR de resíduo em q50 e q90 depois de igualar em q75.

## Limites
- σ sujeito×família (0,04) é hipótese; é o número que mais pesa no poder. Medir no piloto e rodar de novo.
- Sujeitos virtuais paramétricos: sem cansaço, aprendizado, nem custo de troca de família.
- Ajuste rápido por máxima verossimilhança marginal (Gauss–Hermite), não o modelo bayesiano completo; IC do TOST aproximado (soma de variâncias, conservador).
- Réplicas compostas (n = 80 e 110) juntam sujeitos de réplicas diferentes; derivação e confirmação nunca compartilham sujeitos.

## Como rodar
```
node --test quest_plus.test.js quest_session.test.js
node make_fixture.js fixture_js.json && python3 ref_questplus.py fixture_js.json
node simulate_study.js --out sim/deriv --reps 50 --S 60 --k 20            # ≈ 18 min de CPU
python3 analyze_study.py sim/deriv                                        # tabelas A, B, C
python3 analyze_extend.py sim/deriv                                       # n = 40..110 e sim/deriv/corr_n60.json
node simulate_study.js --out sim/conf --reps 12 --S 60 --kmap 4:20,8:10,10:10 --seed 4242 --corr sim/deriv/corr_n60.json
python3 analyze_conf.py sim/conf
```

## Saídas completas

### analyze_study.py
```
SIMULAÇÃO (marginal) — 50 réplicas; DP sujeito×família 0.04; DP entre sujeitos 0.08; DP do item 0,03; lapso verdadeiro 0–0.04 (assumido 0,02); mini-blocos de 8

A. DERIVAÇÃO — fator de ligação em Th_q75 (RMSE e viés, logMAR), fator por item (RMSE), inclinação (viés de log b)
desenho (tent. por track 4/8/10 itens)  tent/suj   n | ligação RMSE 10it  4it | viés lig. máx | item RMSE 8it 10it 4it | P95 item 10it | viés log b: 8it 10it 4it
k10 (40/80/100)          480   20 |   0.0202  0.0241 |   0.0049    | 0.0196 0.0191 0.0199 |   0.0376   | -0.003 -0.015 -0.035
k10 (40/80/100)          480   30 |   0.0166  0.0201 |   0.0026    | 0.0165 0.0156 0.0164 |   0.0313   | -0.007 -0.010 -0.030
k10 (40/80/100)          480   40 |   0.0157  0.0178 |   0.0038    | 0.0147 0.0137 0.0141 |   0.0275   | -0.004 -0.010 -0.026
k10 (40/80/100)          480   60 |   0.0131  0.0139 |   0.0028    | 0.0111 0.0115 0.0114 |   0.0233   | -0.001 -0.004 -0.016
k15 (60/120/150)         720   20 |   0.0186  0.0221 |   0.0061    | 0.0164 0.0162 0.0169 |   0.0312   | -0.003 -0.006 -0.026
k15 (60/120/150)         720   30 |   0.0154  0.0183 |   0.0030    | 0.0137 0.0133 0.0143 |   0.0262   | -0.005 -0.002 -0.020
k15 (60/120/150)         720   40 |   0.0143  0.0160 |   0.0041    | 0.0118 0.0115 0.0122 |   0.0225   | -0.001 -0.001 -0.015
k15 (60/120/150)         720   60 |   0.0116  0.0124 |   0.0025    | 0.0089 0.0095 0.0098 |   0.0185   | +0.003 +0.003 -0.010
k20 (80/160/200)         960   20 |   0.0177  0.0210 |   0.0048    | 0.0142 0.0144 0.0153 |   0.0270   | +0.010 +0.000 -0.020
k20 (80/160/200)         960   30 |   0.0148  0.0172 |   0.0025    | 0.0118 0.0116 0.0128 |   0.0235   | +0.006 +0.001 -0.016
k20 (80/160/200)         960   40 |   0.0136  0.0153 |   0.0025    | 0.0101 0.0099 0.0108 |   0.0197   | +0.007 +0.002 -0.008
k20 (80/160/200)         960   60 |   0.0107  0.0117 |   0.0017    | 0.0079 0.0080 0.0087 |   0.0166   | +0.008 +0.004 -0.003
N80 (80/80/100)          680   20 |   0.0202  0.0218 |   0.0028    | 0.0196 0.0191 0.0153 |   0.0376   | -0.003 -0.015 -0.020
N80 (80/80/100)          680   30 |   0.0166  0.0179 |   0.0012    | 0.0165 0.0156 0.0128 |   0.0313   | -0.007 -0.010 -0.016
N80 (80/80/100)          680   40 |   0.0157  0.0162 |   0.0012    | 0.0147 0.0137 0.0108 |   0.0275   | -0.004 -0.010 -0.008
N80 (80/80/100)          680   60 |   0.0131  0.0123 |   0.0009    | 0.0111 0.0115 0.0087 |   0.0233   | -0.001 -0.004 -0.003

B. CONFIRMAÇÃO — TOST Δ = 0,05; amostra independente n2; fatores da derivação (n1). Três testes:
   q75* = Th_q75 com a incerteza das inclinações no erro-padrão (primário); q75 plug-in = sem ela; q50 = ponto médio da curva
desenho                  n1  n2 | q75*: poder médio / menor / todas | falso equiv. || q75 plug-in: poder / falso || q50: poder / falso | meia-largura IC90 q75* | DP dif.
k10 (40/80/100)          20  20 |   0.24 / 0.06 / 0.00   |   0.049   ||   0.39 / 0.126   ||  0.52 / 0.051 |   0.0404   | 0.0797
k10 (40/80/100)          30  30 |   0.47 / 0.28 / 0.00   |   0.049   ||   0.62 / 0.091   ||  0.75 / 0.060 |   0.0323   | 0.0792
k10 (40/80/100)          40  20 |   0.25 / 0.04 / 0.00   |   0.049   ||   0.44 / 0.126   ||  0.58 / 0.051 |   0.0404   | 0.0797
k10 (40/80/100)          40  30 |   0.48 / 0.24 / 0.00   |   0.049   ||   0.65 / 0.091   ||  0.76 / 0.060 |   0.0323   | 0.0792
k10 (40/80/100)          40  40 |   0.58 / 0.40 / 0.02   |   0.080   ||   0.72 / 0.137   ||  0.85 / 0.074 |   0.0277   | 0.0793
k10 (40/80/100)          40  60 |   0.74 / 0.64 / 0.18   |   0.060   ||   0.83 / 0.109   ||  0.91 / 0.074 |   0.0226   | 0.0802
k10 (40/80/100)          60  60 |   0.79 / 0.70 / 0.34   |   0.060   ||   0.88 / 0.109   ||  0.93 / 0.074 |   0.0226   | 0.0802
k15 (60/120/150)         20  20 |   0.39 / 0.20 / 0.00   |   0.069   ||   0.52 / 0.106   ||  0.61 / 0.051 |   0.0346   | 0.0736
k15 (60/120/150)         30  30 |   0.61 / 0.44 / 0.00   |   0.054   ||   0.75 / 0.086   ||  0.80 / 0.057 |   0.0278   | 0.0736
k15 (60/120/150)         40  20 |   0.42 / 0.28 / 0.00   |   0.069   ||   0.55 / 0.106   ||  0.66 / 0.051 |   0.0346   | 0.0736
k15 (60/120/150)         40  30 |   0.65 / 0.50 / 0.10   |   0.054   ||   0.74 / 0.086   ||  0.83 / 0.057 |   0.0278   | 0.0736
k15 (60/120/150)         40  40 |   0.76 / 0.70 / 0.22   |   0.074   ||   0.81 / 0.117   ||  0.91 / 0.066 |   0.0239   | 0.0738
k15 (60/120/150)         40  60 |   0.86 / 0.80 / 0.54   |   0.063   ||   0.89 / 0.089   ||  0.95 / 0.069 |   0.0195   | 0.0748
k15 (60/120/150)         60  60 |   0.92 / 0.84 / 0.62   |   0.063   ||   0.94 / 0.089   ||  0.99 / 0.069 |   0.0195   | 0.0748
k20 (80/160/200)         20  20 |   0.48 / 0.36 / 0.00   |   0.077   ||   0.57 / 0.103   ||  0.65 / 0.060 |   0.0318   | 0.0703
k20 (80/160/200)         30  30 |   0.70 / 0.56 / 0.14   |   0.066   ||   0.76 / 0.103   ||  0.83 / 0.054 |   0.0255   | 0.0703
k20 (80/160/200)         40  20 |   0.52 / 0.34 / 0.04   |   0.077   ||   0.62 / 0.103   ||  0.71 / 0.060 |   0.0318   | 0.0703
k20 (80/160/200)         40  30 |   0.71 / 0.52 / 0.18   |   0.066   ||   0.78 / 0.103   ||  0.87 / 0.054 |   0.0255   | 0.0703
k20 (80/160/200)         40  40 |   0.79 / 0.62 / 0.32   |   0.071   ||   0.84 / 0.109   ||  0.93 / 0.071 |   0.0219   | 0.0704
k20 (80/160/200)         40  60 |   0.89 / 0.82 / 0.60   |   0.063   ||   0.92 / 0.103   ||  0.97 / 0.060 |   0.0180   | 0.0715
k20 (80/160/200)         60  60 |   0.94 / 0.88 / 0.74   |   0.063   ||   0.96 / 0.103   ||  0.99 / 0.060 |   0.0180   | 0.0715
N80 (80/80/100)          20  20 |   0.37 / 0.22 / 0.00   |   0.049   ||   0.50 / 0.094   ||  0.58 / 0.049 |   0.0350   | 0.0748
N80 (80/80/100)          30  30 |   0.62 / 0.52 / 0.08   |   0.049   ||   0.70 / 0.074   ||  0.80 / 0.051 |   0.0280   | 0.0745
N80 (80/80/100)          40  20 |   0.37 / 0.24 / 0.00   |   0.049   ||   0.51 / 0.094   ||  0.62 / 0.049 |   0.0350   | 0.0748
N80 (80/80/100)          40  30 |   0.62 / 0.42 / 0.08   |   0.049   ||   0.71 / 0.074   ||  0.82 / 0.051 |   0.0280   | 0.0745
N80 (80/80/100)          40  40 |   0.69 / 0.60 / 0.14   |   0.066   ||   0.78 / 0.120   ||  0.88 / 0.069 |   0.0240   | 0.0745
N80 (80/80/100)          40  60 |   0.83 / 0.80 / 0.50   |   0.060   ||   0.88 / 0.086   ||  0.93 / 0.060 |   0.0197   | 0.0757
N80 (80/80/100)          60  60 |   0.90 / 0.84 / 0.64   |   0.060   ||   0.92 / 0.086   ||  0.97 / 0.060 |   0.0197   | 0.0757

C. INCLINAÇÃO — resíduo verdadeiro depois de igualar em q = 0,75 (logMAR)
  L10a: b = 0.10 (âncora 0.10)  resíduo em q50 = -0.000   em q90 = +0.000
  L10b: b = 0.10 (âncora 0.10)  resíduo em q50 = -0.000   em q90 = +0.000
  S4a: b = 0.09 (âncora 0.10)  resíduo em q50 = +0.011   em q90 = -0.011
  S4b: b = 0.11 (âncora 0.10)  resíduo em q50 = -0.011   em q90 = +0.011
  S4c: b = 0.12 (âncora 0.10)  resíduo em q50 = -0.022   em q90 = +0.022
  S4d: b = 0.10 (âncora 0.10)  resíduo em q50 = -0.000   em q90 = +0.000
  S4e: b = 0.08 (âncora 0.10)  resíduo em q50 = +0.022   em q90 = -0.022
```

### analyze_extend.py
```
EXTENSÃO — desenho N80 (80/80/100); 50 réplicas compostas (derivação e confirmação sempre com sujeitos diferentes)

 n1   n2 | erro do fator de ligação (RMSE) | erro por item (RMSE) | poder TOST q75*: médio / menor / todas as 7 | falso equiv. (resíduo = Δ) | meia-largura IC90
  40   40 |            0.0161             |        0.0128        |        0.75 / 0.64 / 0.22           |          0.066           |   0.0240
  40   60 |            0.0161             |        0.0128        |        0.87 / 0.78 / 0.46           |          0.060           |   0.0197
  40   80 |            0.0161             |        0.0128        |        0.92 / 0.88 / 0.62           |          0.034           |   0.0170
  40  110 |            0.0161             |        0.0128        |        0.95 / 0.92 / 0.74           |          0.037           |   0.0144
  60   40 |            0.0126             |        0.0104        |        0.79 / 0.68 / 0.22           |          0.066           |   0.0240
  60   60 |            0.0126             |        0.0104        |        0.92 / 0.86 / 0.70           |          0.060           |   0.0197
  60   80 |            0.0126             |        0.0104        |        0.97 / 0.92 / 0.90           |          0.034           |   0.0170
  60  110 |            0.0126             |        0.0104        |        0.97 / 0.92 / 0.90           |          0.037           |   0.0144
  80   40 |            0.0099             |        0.0090        |        0.83 / 0.70 / 0.38           |          0.066           |   0.0240
  80   60 |            0.0099             |        0.0090        |        0.94 / 0.90 / 0.72           |          0.060           |   0.0197
  80   80 |            0.0099             |        0.0090        |        0.99 / 0.96 / 0.92           |          0.034           |   0.0170
  80  110 |            0.0099             |        0.0090        |        0.99 / 0.96 / 0.94           |          0.037           |   0.0144
 110   40 |            0.0089             |        0.0077        |        0.82 / 0.68 / 0.34           |          0.066           |   0.0240
 110   60 |            0.0089             |        0.0077        |        0.94 / 0.90 / 0.78           |          0.060           |   0.0197
 110   80 |            0.0089             |        0.0077        |        0.99 / 0.96 / 0.92           |          0.034           |   0.0170
 110  110 |            0.0089             |        0.0077        |        0.99 / 0.96 / 0.94           |          0.037           |   0.0144
```

### analyze_conf.py
```
CONFIRMAÇÃO COM TAMANHOS CORRIGIDOS (sessão real; 12 réplicas; n2 = 60; fatores da derivação com n1 = 60) — SIMULAÇÃO
  antes: diferença entre famílias e âncora, RMS 0.059 (faixa 0.131) logMAR; DP entre itens 0.026
  depois: resíduo família−âncora RMS 0.0181 (média -0.0016; máx 0.0441); resíduo por item RMS 0.0150
  TOST q75* aprovado em 92% dos testes de família; todas as 7 juntas em 67% das réplicas; meia-largura IC90 0.0194
```

## Atualização (31/12, depois da revisão do Dr. Juan)

### Limite de 10 minutos por sessão → protocolo de 340 tentativas
680 tentativas por participante foi considerado inviável (atenção, acomodação, olho seco). Novo protocolo: 40/40/50 tentativas por família (10 por item nas famílias de 4 itens; 5 por item nas de 8 e 10) = 340 por participante, em três sessões de no máximo 10 minutos (supõe ≈ 4 s por tentativa; medir no piloto). Confirmação com os 110 do G1.

Simulação (mesmas 50 réplicas, prefixo das tentativas; `DESIGN='N40 (40/40/50)' python3 analyze_extend.py sim/deriv`):
- 80 derivação / 110 confirmação: erro do fator de ligação 0,011; por item 0,012; poder 96% por família; 78% para as 7 juntas.
- 80 / 80: 92% e 64%. 110 / 110: 97% e 82%.
- Comparação, 680 tentativas, 80 / 110: 99% e 94%.
- Falso "equivalente" com resíduo = Δ: 3% a 7%.

### Heurística de volta, mínima e testada
A revisão estrutural (SSIM sob borramento) e o painel de quatro observadores voltam ao protocolo (Fase 2), porque no L.U.N.A. Set foi essa etapa que mudou o tamanho final. Regras: cada ajuste registrado; a tese relata o fator psicométrico e o final; o conjunto final vai para a confirmação da Fase 3 e um ajuste que piore a equivalência é desfeito. A revisão por observadores NÃO foi simulada.

### Saída completa — 340 tentativas
```
EXTENSÃO — desenho N40 (40/40/50); 50 réplicas compostas (derivação e confirmação sempre com sujeitos diferentes)

 n1   n2 | erro do fator de ligação (RMSE) | erro por item (RMSE) | poder TOST q75*: médio / menor / todas as 7 | falso equiv. (resíduo = Δ) | meia-largura IC90
  40   40 |            0.0190             |        0.0168        |        0.51 / 0.32 / 0.04           |          0.066           |   0.0314
  40   60 |            0.0190             |        0.0168        |        0.68 / 0.50 / 0.16           |          0.046           |   0.0257
  40   80 |            0.0190             |        0.0168        |        0.79 / 0.70 / 0.32           |          0.029           |   0.0221
  40  110 |            0.0190             |        0.0168        |        0.86 / 0.78 / 0.44           |          0.040           |   0.0188
  60   40 |            0.0148             |        0.0138        |        0.55 / 0.36 / 0.10           |          0.066           |   0.0314
  60   60 |            0.0148             |        0.0138        |        0.73 / 0.66 / 0.18           |          0.046           |   0.0257
  60   80 |            0.0148             |        0.0138        |        0.90 / 0.82 / 0.58           |          0.029           |   0.0221
  60  110 |            0.0148             |        0.0138        |        0.93 / 0.86 / 0.70           |          0.040           |   0.0188
  80   40 |            0.0114             |        0.0119        |        0.58 / 0.40 / 0.08           |          0.066           |   0.0314
  80   60 |            0.0114             |        0.0119        |        0.80 / 0.72 / 0.34           |          0.046           |   0.0257
  80   80 |            0.0114             |        0.0119        |        0.92 / 0.86 / 0.64           |          0.029           |   0.0221
  80  110 |            0.0114             |        0.0119        |        0.96 / 0.92 / 0.78           |          0.040           |   0.0188
 110   40 |            0.0105             |        0.0102        |        0.58 / 0.40 / 0.16           |          0.066           |   0.0314
 110   60 |            0.0105             |        0.0102        |        0.80 / 0.70 / 0.32           |          0.046           |   0.0257
 110   80 |            0.0105             |        0.0102        |        0.94 / 0.86 / 0.74           |          0.029           |   0.0221
 110  110 |            0.0105             |        0.0102        |        0.97 / 0.92 / 0.82           |          0.040           |   0.0188
```

### Saída completa — 476 tentativas (56/56/60)
```
EXTENSÃO — desenho N56 (56/56/60); 50 réplicas compostas (derivação e confirmação sempre com sujeitos diferentes)

 n1   n2 | erro do fator de ligação (RMSE) | erro por item (RMSE) | poder TOST q75*: médio / menor / todas as 7 | falso equiv. (resíduo = Δ) | meia-largura IC90
  40   40 |            0.0174             |        0.0152        |        0.63 / 0.54 / 0.06           |          0.066           |   0.0274
  40   60 |            0.0174             |        0.0152        |        0.79 / 0.72 / 0.36           |          0.057           |   0.0224
  40   80 |            0.0174             |        0.0152        |        0.87 / 0.80 / 0.52           |          0.040           |   0.0193
  40  110 |            0.0174             |        0.0152        |        0.91 / 0.88 / 0.58           |          0.043           |   0.0164
  60   40 |            0.0136             |        0.0125        |        0.64 / 0.56 / 0.06           |          0.066           |   0.0274
  60   60 |            0.0136             |        0.0125        |        0.85 / 0.80 / 0.48           |          0.057           |   0.0224
  60   80 |            0.0136             |        0.0125        |        0.94 / 0.90 / 0.80           |          0.040           |   0.0193
  60  110 |            0.0136             |        0.0125        |        0.95 / 0.92 / 0.76           |          0.043           |   0.0164
  80   40 |            0.0107             |        0.0107        |        0.70 / 0.62 / 0.16           |          0.066           |   0.0274
  80   60 |            0.0107             |        0.0107        |        0.87 / 0.84 / 0.50           |          0.057           |   0.0224
  80   80 |            0.0107             |        0.0107        |        0.97 / 0.92 / 0.80           |          0.040           |   0.0193
  80  110 |            0.0107             |        0.0107        |        0.98 / 0.92 / 0.88           |          0.043           |   0.0164
 110   40 |            0.0097             |        0.0093        |        0.73 / 0.64 / 0.24           |          0.066           |   0.0274
 110   60 |            0.0097             |        0.0093        |        0.89 / 0.86 / 0.58           |          0.057           |   0.0224
 110   80 |            0.0097             |        0.0093        |        0.95 / 0.88 / 0.80           |          0.040           |   0.0193
 110  110 |            0.0097             |        0.0093        |        0.98 / 0.94 / 0.88           |          0.043           |   0.0164
```
