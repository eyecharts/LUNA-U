# LUNA-U · motor QUEST+ e simulador do estudo

Programa da tese de doutorado do Dr. Juan Carlos Luna da Costa: equalização psicométrica de optotipos (Sloan, L.U.N.A., HOTV, E, anel de Landolt, LEA SYMBOLS®, Tumbling-Hand, Ludic Symbols).

**Estado (31/12/2026):** motor, sessão e tela de teste prontos e testados. O optotipo já aparece sozinho, em área branca, no tamanho angular calibrado. Faltam: LEA SYMBOLS® (aguardam autorização), janela separada do examinador, medida de luminância, tentativas de captura na tela e retomada após fechar a página.

**Abrir no navegador:** https://eyecharts.github.io/LUNA-U/

## O que há aqui

| Arquivo | O que faz |
| --- | --- |
| `index.html` | O teste: calibração da tela (cartão e distância), optotipo isolado em tela cheia da página, teclado físico e teclado virtual com os desenhos, Esc, Backspace, CSV, e uma sessão simulada. |
| `quest_plus.js` | Motor QUEST+ com posterior em duas dimensões (limiar e inclinação), Bayes exato, escolha do estímulo pela menor entropia esperada, N fixo, Esc = erro, desfazer. Sem dependências; roda em Node e no navegador. |
| `quest_session.js` | Sessão com um QUEST+ por família, todas intercaladas em ordem aleatória (mini-blocos ou tentativa a tentativa), itens em blocos balanceados, correção de tamanho por item, Backspace até 10 níveis. |
| `optotypes.js` | Desenho dos optotipos em canvas, em tamanho angular real: anel de Landolt (8 orientações), E (4), letras de Sloan, HOTV, letras L.U.N.A. com os fatores publicados, Tumbling-Hand e Ludic Symbols. |
| `optotype_assets.js` | Fontes e contornos embutidos (ver licenças abaixo). |
| `simulate_study.js`, `analyze_*.py` | Simulação do estudo inteiro (gêmeo digital) e análise: fatores, teste de equivalência, poder. |
| `ref_questplus.py`, `make_fixture.js` | Comparação do motor com uma implementação de referência em Python. |
| `tools/` | Teste do aplicativo em navegador sem tela (`test_page.js`, precisa de `playwright`) e gerador do arquivo único (`build_single.js`). |
| `docs/` | Como usar o motor e o relatório da simulação. |

## No navegador

Abra o endereço acima, ou baixe a pasta e abra `index.html`. Não precisa de internet nem de servidor.

1. **Calibre a tela:** encoste um cartão de crédito e ajuste a barra até a largura coincidir; informe a distância do olho à tela.
2. **Inicie o teste.** O optotipo aparece sozinho. O examinador responde pelo teclado ou clicando no desenho.

Teclas: letras = a própria letra; E e anel = setas (anel também no teclado numérico: 6 direita, 9, 8 cima, 7, 4 esquerda, 1, 2 baixo, 3); mãos = A B C D; símbolos = Q estrela, W coração, X bola, Y peixe; `Esc` = não viu ou chute (erro); `Backspace` = refaz a anterior com o mesmo optotipo.

O painel avisa quando o traço do optotipo fica com menos de 1,5 pixel da tela. Nesse caso o limiar medido não vale: aumente a distância.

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
- Licenças dos optotipos embutidos: fonte Sloan, (c) Denis G. Pelli, livre para pesquisa (uso comercial exige licença do autor); L.U.N.A., (c) Juan C. L. Costa, MIT; Tumbling-Hand, (c) EyeCharts.org, CC BY-NC-SA 4.0; Ludic Symbols, desenhos de Juan C. L. Costa.
- O código deste repositório ainda está sem licença de uso definida.
