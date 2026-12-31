# LUNA-U · motor QUEST+ e simulador do estudo

Programa da tese de doutorado do Dr. Juan Carlos Luna da Costa: equalização psicométrica de optotipos (Sloan, L.U.N.A., HOTV, E, anel de Landolt, LEA SYMBOLS®, Tumbling-Hand, Ludic Symbols).

**Estado (31/12/2026):** motor e sessão prontos e testados. O aplicativo de coleta (desenho dos optotipos, teclado virtual, calibração de tela, CSV completo) ainda não existe.

## O que há aqui

| Arquivo | O que faz |
| --- | --- |
| `quest_plus.js` | Motor QUEST+ com posterior em duas dimensões (limiar e inclinação), Bayes exato, escolha do estímulo pela menor entropia esperada, N fixo, Esc = erro, desfazer. Sem dependências; roda em Node e no navegador. |
| `quest_session.js` | Sessão com um QUEST+ por família, todas intercaladas em ordem aleatória (mini-blocos ou tentativa a tentativa), itens em blocos balanceados, correção de tamanho por item, Backspace até 10 níveis. |
| `index.html` | Painel do motor no navegador: sessão manual (acerto, erro, Esc, Backspace, CSV) e sessão simulada. Não desenha optotipos. |
| `simulate_study.js`, `analyze_*.py` | Simulação do estudo inteiro (gêmeo digital) e análise: fatores, teste de equivalência, poder. |
| `ref_questplus.py`, `make_fixture.js` | Comparação do motor com uma implementação de referência em Python. |
| `docs/` | Como usar o motor e o relatório da simulação. |

## No navegador

Baixe a pasta e abra `index.html` (duplo clique). Não precisa de internet nem de servidor.

Teclas na sessão manual: `1` acerto, `0` erro, `Esc` não viu ou chute, `Backspace` refaz a tentativa anterior.

## No terminal

Precisa de Node 18 ou mais novo. Python 3 com `numpy` e `scipy` só para a referência e a análise.

```bash
git clone https://github.com/eyecharts/LUNA-U.git
cd LUNA-U
npm test                 # 33 testes do motor e da sessão
npm run reference        # motor × referência em Python (iguais até 1e-9)
npm run simulate         # simulação pequena do estudo (4 réplicas)
python3 analyze_study.py sim/deriv
```

A simulação usada no projeto (50 réplicas, cerca de 18 minutos de processamento) e os resultados estão em `docs/SIMULACAO_ESTUDO_v2.md`.

## Avisos

- Os números de simulação são de planejamento. Não são dados de participantes.
- LEA SYMBOLS® é marca registrada da LEA Test Intl, LLC. Este repositório não contém imagens nem vetores dos símbolos, só o nome da família.
- Nenhum dado de paciente entra neste repositório.
- Ainda sem licença de uso definida.
