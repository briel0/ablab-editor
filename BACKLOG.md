# Backlog do AbLab3D

Lista viva do que fazer. Antes de começar algo, olhe aqui. Ao terminar, mova o
item para **Feito** com o commit. Cada item guarda a frase original (das
crianças ou do professor) e a aula de onde veio.

Regra de sempre: **desempenho em máquina fraca vem primeiro** (ver CLAUDE.md).
Item que estoura o orçamento de desempenho não entra, por mais pedido que seja.

---

## Agora

0. **Programação em blocos estilo Scratch** (pedido do professor, 18/12/2026).
   As decisões estão no CLAUDE.md, seção "Programação em blocos". Etapas,
   cada uma testada e mostrada antes da próxima:
   1. Base: `scripts` no formato salvo (versão 2), cópias levam os blocos,
      desfazer do mundo separado dos blocos, testes (Vitest). Feito `251bc79`.
   2. Aba Programar + editor de blocos (ainda sem executar). **É o ponto de
      decisão**: se arrastar o meio de uma pilha, soltar entre blocos, soltar
      dentro de um "C" (inclusive aninhado), encaixar o hexágono, mostrar a
      prévia do encaixe, rolar na borda e apagar soltando na paleta não
      ficarem sólidos no teste, trocar o editor pelo Blockly.
      Feito em 18/12/2026 (testado por script no navegador: todos os casos
      acima passaram). Editor = 9,4 KB gzip, carregado só ao abrir a aba.
      **Falta o teste com as crianças** antes de decidir de vez.
      Depois, no mesmo dia: zoom (+ − =) da área de código, destaque no mundo
      do objeto de um bloco sob o mouse e blocos de giro nos eixos x, y e z.
   3. Execução: ▶ ■ com foto do mundo, 30 passos/s com fatia de tempo,
      Eventos, Controle, Movimento, "tecla pressionada?", teclado dos scripts,
      frente de cada modelo no catálogo + seta no chão.
      Feito em 18/12/2026 (`src/blocks/run.ts`, testado no navegador com
      tecla, giro, clique, ■). Falta testar com as crianças.
   4. Aparência + câmera: balões, cor da paleta (tingir modelos), tamanho,
      mostrar/esconder (sem refazer o lote de arestas), câmera segue, ⛶.
      Feito em 18/12/2026, junto com ▶ ■ na aba Construir (pedido do professor).
   5. Medição: mundo de estresse com 100 atores "sempre gire 5", CPU 6×.
      Ajustar os tetos ou desligar as arestas durante a execução.
      **Parcial (18/12/2026).** `node scripts/medir-scripts.mjs` (com o
      `npm run dev` rodando; `RATE=1` tira o limite de CPU). Sem limite: os
      100 scripts não pesam (p95 ~17 ms parado ou rodando, Normal e arestas).
      Com 6×: inconclusivo, o PC estava carregado e o mesmo caso variou de
      59 a 173 ms, mesmo sem scripts. **Repetir com os outros programas
      fechados** antes de mexer nos tetos.
      Repetido com menos programas abertos: 6× deu p95 ~210 ms sem script
      nenhum, e a versão de antes dos blocos (`61116a1`) deu 175 ms. Ou seja,
      o 6× pelo script não se compara com o 6× do DevTools (28,7 ms em
      16/12). Medir os blocos no DevTools ou num PC da escola.

0b. **Pintar as peças** (aula 1: "Pintar o objeto, tipo a aba fantasias do
   Scratch"). Decisões no CLAUDE.md, seção "Pintura". Etapas:
   1. Protótipo só do pincel (bloco, esfera, elefante), medido. **Ponto de
      decisão**: traço sem emendas visíveis e sem engasgar em máquina fraca.

      Feito em 18/12/2026 (`src/paint/`, página `/tools/paint.html`): pincel,
      borracha e espelho, sem emendas nas quinas. Varredura dos 73 modelos,
      formas e esboços: nenhum trecho divide tinta com outro.
      PC dev, Chrome à parte, cliques reais, CPU 6× (ambulância, casa,
      parede de 20 m): quadro mediana 17 ms; p95 34–50 ms com pincel médio e
      33–67 ms com pincel no máximo + espelho; só girando: 17–33 ms. O 6×
      por script é mais duro que o do DevTools (ver blocos, item 0).
      **Falta** medir num PC da escola (GPU fraca).
   2. Aba Pintar, ferramentas e desfazer.
      Feito em 18/12/2026 (testado por script no navegador). JS inicial
      329,4 KB (+1,1); a oficina é um arquivo à parte (8,5 KB). CPU 6×:
      abrir a peça 0,8–1,3 s, 1º balde 0,8 s, os seguintes 0,07–0,3 s. As
      abas do topo ficaram com o ícone em cima, senão a barra ganhava
      rolagem em 1366 px. Falta o teste com as crianças e num PC da escola.
   3. Salvar, copiar e teto de 50. Feito em 18/12/2026 (testado no navegador:
      mundo da versão 2 abre, pintura sobrevive a recarregar, cópia se separa
      ao ser pintada, 51ª é barrada). JS inicial 330,7 KB (328,3 antes da
      pintura); o recorte da pele só é baixado em mundo com pintura.

0c. **Variáveis e operadores** (22/12/2026). Decidido: só variáveis "para
   todos"; elas mantêm o valor entre execuções, como no Scratch; apagar uma
   variável apaga os blocos dela. O encaixe dos redondos e hexágonos tem que
   ser mais folgado que o do Scratch (os alunos erram a posição). "Tocando em"
   fica para depois. Etapas:
   1. Formato (versão 4) e execução, com testes. Feito. JS inicial 331,3 KB
      (+0,5).
   2. Blocos redondos no editor, operadores e encaixe folgado. Feito em
      22/12/2026 (testado no navegador). O campo acende em amarelo e vale a
      área: o mouse em cima, ou o bloco só encostando (`src/blocks/snap.ts`).
      JS inicial igual; o editor foi a 13,2 KB. **Falta testar com os alunos.**
   3. Criar, renomear e apagar variáveis, etiquetas na tela. Feito em
      22/12/2026 (testado no navegador). Apagar leva os blocos junto, também
      dos passos de desfazer. Teto de 20 variáveis.
   4. Joguinho de prova, mundo de estresse, CLAUDE.md. Feito em 22/12/2026.
      `tools/games/a-lenda-do-cristal.json` (176 objetos, 1458 blocos),
      jogado até o fim por script no navegador. No PC dev sem limite de CPU:
      com o jogo, 168 draw calls, 41 mil triângulos, p95 21 ms; no mundo de
      estresse, 302 draw calls, p95 21–26 ms. **Falta**: CPU 6× e PC da escola.
      O mundo de estresse dá 381 mil triângulos, acima do teto de 300 mil.

0d. **Grudar peças** (23/12/2026). Decisões no CLAUDE.md, seção "Grudar".
   Fazer no `main`, **antes** da sala de aula (item 13, pausada), e adaptar a
   sala a ele depois.
   Feito em 23/12/2026 na `feat/grudar` (testado no navegador: grudar,
   arrastar, girar, escalar, peça só, ▶ ■, recarregar, duplicar). JS inicial
   331,3 → 334,05 KB. **Falta** o teste com as crianças e medir conjuntos
   grandes num PC da escola.
   **Medido (23/12/2026)** no mundo de estresse, PC dev. Sem limite de CPU,
   tudo nos 48 Hz da tela (p95 21–22 ms). CPU 6× pelo script: girar,
   arrastar e rodar blocos ficam como nas peças soltas; 300 peças em
   conjuntos rodando = 8 ms de script por quadro. **Soltar o arrasto de um
   conjunto de 300 trava ~0,4 s** (354–437 ms; de 100: 21–167 ms). Alças em
   "Com arestas" passam de 33 ms (p95 39–66 ms), mas também com uma peça
   solta: não vem do Grudar.

1. **Primeira tela em "3G rápido"** (orçamento: ≤ 5 s) nunca foi medida.

2. **Limite de triângulos do mundo** (achado nos testes de 16/12/2026)
   - Há teto por peça (3 mil) e de objetos (300), mas nada limita o total:
     300 × 3 mil = 900 mil. Já era possível com os modelos do catálogo.
   - 18/12/2026: o mundo de estresse novo (pior caso) tem 381 mil triângulos, e
     300 ambulâncias dariam 840 mil.
   - Medido: 300 esboços pesados = 688 mil triângulos (teto: 300 mil) e
     602 draw calls no "Com arestas". No PC dev o quadro ficou em 21 ms,
     mas a UHD 600 deve sentir.
   - Proposta: contar os triângulos do mundo e avisar perto do teto, como o
     aviso de 300 objetos. Em aberto: o número (300 mil?) e se bloqueia ou
     só avisa.

## Sala de aula (em projeto, 18/12/2026)

Todo mundo no mesmo ambiente, **até ~10 crianças por sala**. A cena desejada é
construir juntos e também andar e visitar. Ordem decidida: primeiro o mundo
compartilhado, depois os personagens.

13. **Mundo compartilhado** (sala com código, todos editam o mesmo mundo).
    Precisa de servidor. **Pausada em 23/12/2026** para fazer o Grudar (0d)
    antes; o trabalho está na `feat/sala`. Propostas ainda não confirmadas:
    - Teto de 300 objetos continua valendo para a sala (~30 por criança).
    - Cada um só mexe no que criou; o professor mexe em tudo.
    - Quem selecionou primeiro segura a peça. Ctrl+Z desfaz só as próprias ações.
    - ▶ roda só na tela de quem apertou.
    - Sem nome de criança (LGPD): avatar escolhido na turma.
    - **Decidido (18/12/2026):** aula online, cada criança em casa. O
      professor carrega o arquivo e abre a sala; o mundo fica **no servidor**
      enquanto ela está aberta, para a aula não cair se o professor cair. No
      fim ele baixa o arquivo, encerra, e o servidor apaga o mundo.
    - Cada objeto precisa guardar o avatar do dono no arquivo, para a
      criança continuar dona dele na aula seguinte.
    - Servidor: VPS do Gabriel (ou serviço parecido). Node + WebSocket, sala
      na memória com cópia periódica em disco, atrás de HTTPS (ex.: Caddy num
      subdomínio). Senha para criar sala, limites de tamanho e validação,
      sem chat, sala esquecida expira.

14. **Passear com robôs personalizados** (depois do 13). Robôs como o
    robô-avatar do outro AbLab (`../ablab/src/robot`: 6 categorias de peça, 6
    opções, uma cor por peça), aqui em 3D. Robô justifica o movimento durinho,
    sem animação de pernas.
    - Peças low-poly juntas num desenho só por robô.
    - Em aberto: subir e pular nas coisas é essencial?

## Próximos

3. **Desenhar mais "Fusion"** (aula 1: "Formas arredondadas no desenhar").
   Nenhum soma draw calls (cada forma é uma peça só); conferir triângulos e
   "Com arestas". Feitos: cantos, formas prontas, esboço com Juntar/Furar
   (ver "Feito"). Falta, nesta ordem:
   1. Desenhar na lateral: o primeiro clique escolhe a face (sem seletor), a
      câmera olha a face de frente, a forma cresce para fora. Grade alinhada
      à face; só faces planas e grandes. E botão "Pôr em pé" nas
      Propriedades (gira 90° e apoia no chão).
   2. Afunilar: topo menor que a base (pirâmide, cone, telhado), opção nas
      Propriedades como os Cantos.
   3. Girar (revolve): meio perfil girado em volta de um eixo (vaso, copo,
      torre). Limitar os passos para ficar ≤ 3 mil triângulos.
   - Fora: somar/subtrair objetos (CSG: biblioteca grande e cálculo pesado
     na CPU fraca), curvas livres, cotas/restrições.
   - Talvez depois: borda arredondada no topo (Fillet 3D, mais triângulos);
     arredondar canto a canto; editar os pontos de uma forma já confirmada.

4. **Linhas de referência 3D** (aula 1: "Linhas de referência 3D")
   - Em aberto: o que é? Tracejado do objeto até o chão enquanto move (estilo
     Tinkercad)? Eixos X/Y/Z fixos no mundo? Outra coisa?

12. **Figurinhas pra colar nos objetos** (ideia do Gabriel, 18/12/2026).
   - Proposta: carimbo na aba Pintar. Escolhe a figurinha, vê a prévia na
     peça e clica para colar. Vira pixels na pele da pintura: sem draw calls
     nem formato novo, e salvar, copiar, desfazer e borracha já funcionam.
   - Figurinhas: emojis desenhados num canvas (nada a baixar).
   - A fazer: projetar a imagem de frente na superfície (o pincel é uma bola
     em 3D), tamanho e girar 45°.
   - Limites: entorta em quina e esfera, borra em peça muito grande e conta
     no teto de 50 pinturas.
   - Em aberto: colar e pronto basta, ou precisa mover depois? Adesivo solto
     custa geometria, desenho e formato próprios.

## Observar na próxima aula

5. **Modos de cor / visão confortável** (aula 1: "Cores muito desbotadas, talvez
   adicionar modos diferentes de cores (visão mais confortável, etc)")
   - As cores já ficaram mais vivas (tone mapping desligado). Ver se as
     crianças ainda reclamam antes de criar modos de cor.

6. **Botão de recentralizar** (aula 1: "Botão de reposicionar e botão de recentralizar")
   - Só o "reposicionar" foi feito. "Recentralizar" (apontar a câmera para o
     objeto selecionado) já existe na tecla F; ver se as crianças sentem falta
     de um botão.

## Otimizações possíveis (não planejadas)

Só entram se uma medição pedir. Decidido em 16/12/2026, depois de conferir os
arquivos: os 16 modelos têm 1 malha cada, mas o three.js desenha **um pedaço
por material** (1,94 draw calls por modelo), e o "Com arestas" cria uma linha
por pedaço (o dobro). Todos os materiais são opacos e simples.

- **Limite de cores por modelo** no pipeline (ex.: no máximo 3): o professor
  não quer por enquanto, porque limita os modelos que podem entrar.
- "Juntar malhas por material" **não serve**: os modelos já são 1 malha só.

## Depois (fora da v1)

- **Instancing** (regra 4 do CLAUDE.md): só quando a medição mostrar que
  juntar malhas não basta. Mexe na seleção e nas alças: fazer em branch + PR
  com preview.

7. **Selecionar com o quadradinho do mouse** (aula 1). Precisa de seleção
   múltipla (mover, apagar, copiar vários de uma vez). Trabalho médio/grande.
9. **Personalizar pessoas/bonecos** (aula 1, parte de "Pessoas, bonecos (personalização)").
10. **Servidorzinho, ambiente pra todo mundo andar junto** (aula 1). Outro
    produto: multijogador, servidor, moderação, LGPD com crianças. Bem mais tarde.
11. **Aba de configurações visuais** (17/12/2026). Opções que deixam mais
    bonito mas custam GPU, desligadas por padrão. A primeira seria o
    antialiasing (MSAA, `gl.antialias`), que tira o serrilhado das bordas e das
    linhas do "Com arestas". Foi testado com `/?aa` e fica bem melhor, mas
    ficou fora do padrão pelo custo em GPU integrada (regra 2), e as crianças
    provavelmente nem reparam. O contexto WebGL só lê essa opção quando é
    criado: mudar a opção exige recriar o Canvas (ou recarregar a página).

## Medições

Mundo de estresse (`/?medir&estresse`, 300 objetos), botão "Girar 10 s".

| Data | Onde | FPS médio | p95 | Draw calls (máx) | Triângulos (máx) | JS gzip |
|---|---|---|---|---|---|---|
| 16/12/2026 | PC dev, Chrome controlado pela automação, sem limitar CPU | 47,9* | 21,2 ms | **443** | 32 mil | **353,5 KB** |
| 16/12/2026 | PC dev (Iris Xe, tela 48 Hz), Chrome normal, CPU 6× | 47,6† | 28,7 ms (pior 45) | **407** | 31 mil | **353,5 KB** |
| 16/12/2026 | Catálogo novo (73 modelos), PC dev, automação, sem limitar CPU, Normal | 47,7* | 22,4 ms (pior 39) | 384 | 115 mil | **355,4 KB** |
| 16/12/2026 | Idem, "Com arestas" | 41,7* | **51,8 ms (pior 147)** | **766** | 115 mil | **355,4 KB** |
| 16/12/2026 | Bancada industrial (19 esboços com furos), PC dev, automação, Normal / Com arestas | 48* | 21,2 / 21,8 ms (pior 23,6) | 21 / 40 | 9,5 mil | **356,7 KB** |
| 17/12/2026 | Mundo de estresse, "Com arestas" com as linhas juntas num desenho só | 47,9* | 21,4 ms (pior 21,8) | **385** | 115 mil | **356,7 KB** |
| 17/12/2026 | Idem, com chão/luz novos e arestas cinza semitransparentes | 48* | 21,3 ms (pior 23,3) | **385** | 115 mil | **358,3 KB** |
| 16/12/2026 | Pior caso: 300 esboços pesados, todos diferentes, Normal / Com arestas | 47,9* | 21,2 / 21,2 ms (pior 22,7) | 302 / **602** | **688 mil** | **356,7 KB** |
| 18/12/2026 | Estresse, parado, sem limitar CPU, Normal / Com arestas | 60 | 17,1 / 17,6 ms (pior 19) | 385 | 115 mil | **360,9 KB** |
| 18/12/2026 | Idem, 100 scripts rodando, girando | 60 | 17 / 18,8 ms (pior 33) | 385 | 115 mil | **360,9 KB** |
| 18/12/2026 | **Estresse novo** (pior caso, não comparar com as linhas acima), cores juntas, sem scripts, Normal / Com arestas | 60 | 18,5 / 18,3 ms (pior 32) | 302 / 303 | **381 mil** | 328,3 KB |

\* No Chrome da automação o FPS fica preso perto do limite da tela; vale o
tempo de quadro e os draw calls, não o FPS.

† A tela do PC dev roda a 48 Hz, então o FPS nunca passa de 48. Por isso o
orçamento passou a usar tempo de quadro (p95 ≤ 33 ms, pior ≤ 50 ms).

## Feito

Aula 1 (16/12/2026).

- **Ctrl+C / Ctrl+V** `148c8c4` ("Ctrl C / Ctrl V"): mais Ctrl+X. Cola **na mesma
  posição** ("Quando copia, tem que aparecer na mesma posição").
- **Botão Reposicionar** `937b209` ("Botão de reposicionar"): canto da vista + tecla H,
  leva a câmera de volta ao começo.
- **Minhas cores** `99a386a` ("Criar as próprias cores"): "+" abaixo da paleta, até 6
  cores guardadas no navegador.
- **Lembrar Com arestas e a grade** `2abcc25` ("Ele não salva o com arestas / sem arestas").
- **Nome do mundo** `261a004` ("Opção de nomear projeto"): vira o nome do arquivo ao
  salvar; vai dentro do arquivo. Vários mundos continuam fora da v1.
  Depois de testar no cabeçalho (incomodava, e só serve para o arquivo),
  passou a ser pedido numa janela ao clicar em Salvar `7e3629c`. Se um dia
  vierem vários mundos, o nome volta a ficar à vista.
- **Contorno no lugar do blocão** `0d0a240` ("Aparece um blocão enquanto o objeto não
  carrega"): caixa de linhas brancas finas até o modelo chegar.
- **Cores mais vivas** `7fe729b` ("Cores muito desbotadas"): tone mapping desligado,
  luzes e grade reajustadas. Modos de cor: ver item 5.

Desenhar (16/12/2026):

- **Linhas abertas, estilo Fusion** `3f719b2` (22/12/2026, "nem toda linha
  precisa virar polígono"): a linha fica no esboço e o que as linhas
  fecharem (pontas, meio, cruzamentos ou lados de uma forma) vira forma; o
  que sobrar solto some no "Dar altura". Voltar a um desenho já terminado
  ficou pra depois. A observar: no Furar, uma linha que atravessa a forma
  apaga o pedaço menor.
- **Cantos arredondados** `b522072` ("Formas arredondadas no desenhar"): opção
  Cantos (Retos / Pouco / Médio / Muito) nas Propriedades das formas
  desenhadas; os pontos originais ficam guardados.
- **Retângulo, círculo e polígono** `b777d25`: barra do Desenhar com Linhas /
  Retângulo / Círculo / Polígono (L, R, C, P).
- **Esboço com Juntar / Furar** `14e000f` (cobre "furos"): várias formas no
  mesmo esboço, juntadas ou recortadas em 2D (polygon-clipping, carregado só
  com o Desenhar), "Dar altura" vira uma peça só. Pior peça: 2.708
  triângulos.
- **Ajustar antes de confirmar** (18/12/2026, "tá difícil acertar as
  circunferências"): a forma pronta fica solta no esboço; arrastar por
  dentro move, puxar os pontos ajusta, clicar fora ou Enter confirma. Nas
  Linhas, dá pra arrastar os pontos já marcados.
- **Ctrl+Z no Desenhar**: enquanto desenha, Desfazer/Refazer (botões e
  Ctrl+Z/Ctrl+Y) andam pelo esboço (ponto, forma, altura), não pelo mundo.
- **"Com arestas" dentro do orçamento** (17/12/2026): as linhas de todos os
  objetos viram um desenho só (`EdgeBatch.tsx`), refeito quando entra ou sai
  objeto (~1 ms) e corrigido só no pedaço de quem se mexe (0,17 ms por
  quadro no mundo de estresse). Draw calls 766 → 385. O p95 de 52 ms medido
  antes não se repetiu: no PC dev o tempo de quadro fica igual nos dois
  modos (a Iris Xe esconde o custo), por isso vale o teto de draw calls.
  Decidido não fazer "arestas por objeto": com o custo resolvido, a visão
  global continua mais simples pra criança.
- **Memória das formas desenhadas** `823b67f`: geometrias que nenhum objeto usa
  são liberadas 2 s depois de o mundo mudar.

Catálogo (16/12/2026):

- **Catálogo novo** `fb4daa4` ("Arbusto grandão", "Aba de animais", "Mais
  variedade", "Casa, janela, geladeira...", "Pessoas, bonecos", "Árvore com
  neve"): 16 → 73 modelos em 6 abas, todos CC0 do Kenney.
- **Importação processa os modelos** `36eda8e`: tira animações, junta
  pedaços (bichos e carros de 5–7 para 1 draw call), confere o orçamento.

Desempenho (16/12/2026):

- **Ferramentas de medição** `d4f3417`: painel `/?medir` e mundo de estresse
  `/?estresse`, só no modo dev. Ficha técnica e orçamento no CLAUDE.md.

Idiomas (17/12/2026):

- **Interface em inglês** `6e66ae7`: abre no idioma do navegador (português
  se for português, senão inglês); o botão 🌐 troca, salva o mundo e
  recarrega. Sem biblioteca: `t('frase em português')` + `src/i18n.en.ts`
  (o `tsc` acusa tradução faltando). Catálogo com campo `en`; a busca acha
  nos dois idiomas. O inglês é um arquivo à parte (3,3 KB) baixado só por
  quem usa inglês; JS inicial +0,9 KB (358,3 KB).
  Falta: objetos já colocados guardam o nome no idioma em que foram criados
  (trocar o idioma não renomeia "Árvore 2"); a busca das Formas só olha o
  idioma atual. Conferir o layout em inglês em 1366×768.

Desempenho (18/12/2026, depois da revisão do projeto):

- **Um draw call por modelo** `440a35a`: as cores de cada modelo viram cor nos vértices
  ao carregar (`mergeParts.ts`). Os arquivos GLB não mudaram, e
  `geometry.userData.parts` guarda a faixa de cada pedaço para a pintura
  (item 8). Decidido: o vidro (janela, geladeira, fogão) fica **opaco**.
- **JS inicial 360,9 → 328,3 KB** `2df6a70`: o react-three-fiber puxava o three.js
  inteiro (`r3fThree.ts`).
- **Arrastar e dar zoom na área de código** `d1089c7` não redesenha mais o editor.
- **Mundo de estresse** trocado pelo pior caso de verdade.

Blocos (18/12/2026):

- **Temas dos blocos** `20e03a7`: alto contraste (◐) e gatinho ou cachorrinho nos
  blocos de evento (🐾), com orelhas que mexem só com o mouse em cima (cada
  uma sozinha, a que está sob o mouse). Fonte
  dos blocos igual à do Scratch no Windows (Segoe UI).
- **Engasgo ao abrir o Desenhar** `7aa74a8` (relato: "travamento ao trocar de
  ferramenta"): os materiais eram descartados ao sair e 3 shaders recompilavam a
  cada abertura. No PC dev com CPU 6×, pior quadro de 208–375 ms antes e
  146–333 ms depois (o resto ainda sem explicação). Falta confirmar com quem
  relatou se era isso.

---

## Decisões (16/12/2026)

- **Máquina-alvo** (a pior das duas decide):
  - Notebook de entrada Windows: Celeron N4020/N4500, Intel UHD 600, 4 GB, 1366×768, Chrome.
  - Chromebook educacional: MediaTek MT8183 / Kompanio 500 (ARM), Mali-G72, 4 GB, 1366×768.
  - Rede: Wi-Fi de escola, lenta e dividida.
  - Sem uma dessas à mão: medir no PC de desenvolvimento com CPU 6× mais lenta
    (DevTools → Performance) e rede "3G".
- **Orçamento de desempenho** (primeiro chute, revisar após a 1ª medição):
  - FPS girando a câmera ≥ 30 na máquina-alvo (≥ 60 no PC dev com CPU 6×).
  - 0 quadros com a cena parada.
  - Draw calls ≤ 400 e triângulos ≤ 300 mil no mundo de estresse.
  - Por modelo: ≤ 200 KB e ≤ 3 mil triângulos.
  - JS inicial ≤ 350 KB comprimido (hoje 352 KB); não cresce sem justificar no commit.
  - Primeira tela usável ≤ 5 s em "3G rápido".
- **Fluxo de trabalho**: commits pequenos, um por assunto, direto no `main` por
  enquanto. Mudança arriscada (ex.: instancing) vai em branch + PR com preview
  do Vercel, testado na máquina-alvo.
- **Backlog**: este arquivo, dentro do git.
