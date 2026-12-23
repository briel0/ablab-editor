# AbLab

Editor 3D web inspirado no Roblox Studio, com uma "caixa de ferramentas" de
modelos 3D. Público: crianças de 9–12 anos usando sozinhas, mouse + teclado.
Interface em português ou inglês: abre no idioma do navegador (português se
for português, senão inglês) e o botão 🌐 troca (recarrega a página). Estilo
"Studio simplificado". Texto novo vai em `t('frase em português')` com a
tradução em `src/i18n.en.ts` (o `tsc` acusa se faltar); o inglês vem num
arquivo à parte, baixado só por quem usa inglês.

## ⚠️ PRIORIDADE MÁXIMA: DESEMPENHO

O AbLab precisa rodar bem **no pior PC possível** (PC de escola, GPU integrada
antiga, pouca RAM). Toda decisão passa por isso. **Recurso que custa desempenho
em PC fraco perde, sempre.** Na dúvida entre bonito e rápido, escolha rápido.

Regras obrigatórias:

1. **Renderizar só quando algo muda**: `<Canvas frameloop="demand">`. Nunca
   trocar para `"always"`. Mudanças fora do React chamam `invalidate()`.
2. **`dpr` limitado**: `dpr={[1, 1.5]}`. Antialias desligado ou barato.
3. **Sem sombras dinâmicas**, sem pós-processamento, sem reflexos/HDRI pesado.
   Iluminação = ambiente/hemisfério + 1 direcional sem shadow.
4. **Geometria/material compartilhados**: cópias do mesmo modelo reutilizam a
   geometria (cache do `GLTFLoader` + clone raso). Ao carregar, as cores lisas
   de um modelo viram um desenho só (`src/scene/mergeParts.ts`; o vidro fica
   opaco), e `geometry.userData.parts` guarda qual pedaço é qual. Materiais das Parts vêm de um
   cache por cor. Se houver muitas cópias, usar instancing.
5. **Teto de objetos na cena** (`MAX_OBJECTS` em `src/config.ts`), com aviso
   amigável para a criança ao atingir.
6. **Nada de setState React a cada frame**. Durante arrasto/transform, mexer
   direto no `Object3D` via ref; gravar no store Zustand só ao soltar.
   Componentes assinam o store com seletores finos (nunca o store inteiro).
7. **Modelos leves**: só low-poly (GLB, idealmente < 200 KB cada). Modelos
   carregam sob demanda (só quando a criança coloca no mundo). Miniaturas são
   imagens estáticas pré-geradas, nunca canvases 3D vivos.
8. **Bundle enxuto**: nada de libs grandes para coisas pequenas.
9. Antes de adicionar qualquer recurso, perguntar: "isso roda na máquina-alvo?"
   e medir (ver abaixo). Recurso que estoura o orçamento não entra.

### Máquina-alvo (a pior das duas decide)

| | Notebook de entrada (Windows) | Chromebook educacional |
|---|---|---|
| CPU | Intel Celeron N4020 / N4500 | MediaTek MT8183 / Kompanio 500 (ARM) |
| GPU | Intel UHD 600 integrada | Mali-G72 MP3 integrada |
| RAM | 4 GB (dividida com a GPU) | 4 GB |
| Tela | 1366×768 | 1366×768 |
| Rede | Wi-Fi de escola, lento e dividido | igual |

Sem uma dessas à mão: medir no PC de desenvolvimento com o Chrome limitando a
CPU em 6× (DevTools → Performance) e a rede em "3G rápido".

### Orçamento de desempenho

Medido no **mundo de estresse** (300 objetos) em 1366×768. Primeiro chute
(16/12/2026): ajustar depois de medir, anotando o motivo aqui.

- 16/12/2026: a meta era "≥ 60 FPS no PC dev com CPU 6×", mas a tela do PC
  dev roda a 48 Hz e o FPS nunca passa disso. Tempo de quadro (p95 e pior)
  não depende da tela.
- O PC dev (Iris Xe) tem GPU 3–4× mais forte que a UHD 600, e limitar a CPU
  não simula GPU fraca. O teto de draw calls é o que representa a GPU fraca.

| Métrica | Teto |
|---|---|
| Tempo de quadro girando a câmera | ≥ 30 FPS na máquina-alvo; no PC dev com CPU 6×: p95 ≤ 33 ms e pior quadro ≤ 50 ms |
| Quadros com a cena parada | 0 |
| Draw calls | ≤ 400 |
| Triângulos na cena | ≤ 300 mil |
| Por modelo do catálogo | ≤ 200 KB e ≤ 3 mil triângulos |
| JavaScript inicial | ≤ 350 KB comprimido (gzip); não cresce sem justificar no commit |
| Primeira tela usável | ≤ 5 s em "3G rápido" |

### Como medir (só no modo dev)

`npm run dev` e abrir `/?medir`: painel com FPS, draw calls e triângulos, e o
botão "Girar 10 s", que dá sempre a mesma volta em torno do mundo e mede FPS
médio, p95 e pior quadro. `/?medir&estresse` carrega o mundo de estresse no
lugar do mundo salvo (e não salva nada). Nada disso vai para o build de produção. Tamanho do JS:
saída do `npm run build`.

No build, o `@react-three/fiber` recebe só as classes do three.js listadas em
`src/scene/r3fThree.ts` (o resto fica fora do pacote). Tag 3D nova no JSX
entra nessa lista; `npm test` acusa se faltar.

## Backlog

O que fazer, em que ordem e as decisões tomadas ficam em `BACKLOG.md`. Olhe
lá antes de começar algo e atualize ao terminar (item vai para "Feito" com o
commit).

## Stack

Vite + TypeScript + React + React Three Fiber + Zustand. As alças de
mover/girar/escalar são nossas (`src/scene/Handles.tsx`), estilo Studio: por
fora do objeto, tamanho constante na tela, picking em espaço de tela.
Persistência: IndexedDB (`idb-keyval`) com autosave + exportar/importar `.json`.
Testes: `npm test` (Vitest, em `tests/`), para a lógica que roda sem
navegador (formato salvo, execução dos blocos).
Hospedagem: Vercel (site estático) + Vercel Web Analytics (só tráfego, sem
cookies). Eventos de uso passam por `track()` em `src/analytics.ts`, hoje um
no-op — **nunca coletar dados que identifiquem crianças** (LGPD).

## Escopo da v1

- Só montar: colocar, mover, girar, escalar, duplicar, apagar.
- Câmera: botão direito orbita em volta do que está no centro da tela
  (estilo Tinkercad), roda apertada arrasta, WASD/QE anda, roda = zoom, F foca.
- Barra: Selecionar / Mover / Girar / Escalar + grade liga/desliga com passo
  (padrão 1 unidade, 15°). Objeto se apoia na superfície sob o mouse.
- Ctrl+D duplica, Delete apaga, Ctrl+Z/Ctrl+Y desfaz/refaz.
- Painel "Adicionar ao mundo": categorias + miniaturas + busca + arrastar pro mundo.
- Formas (aba "Formas"; no código, Parts): bloco, esfera, cilindro, cunha, com paleta de cores.
- Propriedades: nome, cor (Parts), travar (Anchored).
- Baseplate inicial. Um mundo salvo por navegador.
- Números ao vivo estilo Tinkercad durante mover/girar/escalar (etiqueta
  flutuante escrita direto no DOM) + posição/rotação/tamanho editáveis no
  painel (digita e Enter; setas ↑↓ ajustam; vírgula ou ponto). Escalar com
  Shift mantém a proporção (base continua no chão). Rotação usa ordem Euler `YXZ`.

- ✏️ Desenhar (tecla 5): clica pontos no chão ou no topo de um objeto
  (gruda na grade), fecha no ponto verde; Enter solta a linha aberta. O que
  as linhas fecharem vira forma e o resto é só apoio
  (`src/scene/sketchPlanar.ts`). Depois, "Dar altura": mexe o mouse e clica. Vira uma Part `shape: 'sketch'` com `points` normalizados
  no quadrado unitário (o tamanho real fica no `scale`). Forma terminada
  fica solta (mover / puxar pontos) até o clique fora ou Enter
  (`src/scene/sketchShapes.ts`).
  **Estilo Fusion, mas só o simples** (regra mudada em 16/12/2026):
  esboço com linhas, retângulo, círculo, polígono e furos; operações que
  geram **uma peça só** (extrudar, afunilar, girar, arredondar cantos).
  Fora: operações entre objetos (somar/subtrair, CSG), curvas livres,
  cotas e restrições. Cada forma ≤ 3 mil triângulos; curvas em passos
  ≤ 15° (lisas no "Com arestas", que marca a partir de 30°).

**Fora da v1:** seleção múltipla (o quadradinho), Explorer, vários
mundos. Agrupar entrou como "Grudar" (abaixo).

## Grudar (decidido em 23/12/2026)

Montar uma coisa com várias peças e mover, girar e copiar tudo junto. Lógica
sem navegador em `src/groups.ts`; o "pivô" que move as peças juntas, em
`src/scene/rig.ts`. A peça líder (`group` = id dela) guarda os blocos.

- **🔗 Grudar**: com uma peça selecionada, aperta o botão e clica nas outras
  (elas acendem ao entrar). Enter ou clique no vazio termina. As peças não
  precisam se encostar.
- **Selecionar**: o 1º clique pega o conjunto e o 2º pega só a peça, que pode
  ser movida, escalada, pintada ou apagada sem sair dele.
- **Soltar**: com uma peça selecionada, tira só ela (sai sem blocos); com o
  conjunto selecionado, desmonta tudo, e os blocos ficam com a primeira peça
  (aquela em que o Grudar começou).
- **Sem camadas**: grudar dois conjuntos faz um só. No formato, cada objeto
  ganha só o número do grupo, sem hierarquia.
- **Escala**: o conjunto só escala proporcionalmente (esticar peças giradas
  daria uma forma torta, que posição/rotação/tamanho não guardam).
- **Blocos**: o conjunto é um ator só. Ao grudar, as pilhas das peças vão
  todas para a lista do conjunto. "Mova" e "gire" levam tudo, girando em
  torno do centro.
- Valem para o conjunto inteiro: apagar, Ctrl+D, Ctrl+C/V (a cópia leva os
  blocos), travar, aparência nos blocos (um balão só), "câmera segue" e
  "outro objeto" (mesmo que antes apontassem para uma peça).
- A pintura continua por peça, e cada peça conta no `MAX_OBJECTS`.
- A "frente" do conjunto é a da peça líder. Com o conjunto inteiro
  selecionado não há nome, cor, números nem Alinhar (só numa peça).
- Desfazer um Grudar devolve cada pilha à peça de origem, sem apagar o que
  foi editado nos blocos depois. Formato: versão 5.
- Com o ▶ rodando não se gruda nem solta.
- Depois: quadradinho do mouse, ímã de encaixe e juntas (rodas que giram).

## Programação em blocos (decidido em 18/12/2026)

Cada objeto pode virar um **ator** com scripts em blocos, o mais perto
possível do Scratch (formas, cores, textos, encaixe). Plano e etapas no
`BACKLOG.md`.

- **Aba "Programar"** (o botão do topo alterna com "Construir"): layout do
  Scratch, com paleta, área de scripts, a vista 3D pequena no lugar do palco,
  ▶ ■ e o botão ⛶ (tela cheia). O ator é o objeto selecionado (clique na vista);
  embaixo da vista fica a lista **só dos objetos que têm blocos**. Não há
  scripts do Palco.
- **▶ ■ aparecem nas duas abas** (no canto da vista). Em Construir, rodando,
  ferramentas e painéis ficam apagados e travados.
- **▶ tira uma foto do estado dos objetos e ■ volta para ela** (estilo
  Roblox). Durante a execução o mundo fica travado (alças, colocar, apagar),
  mas **os blocos continuam editáveis**, e o ■ não desfaz os blocos.
- **Blocos**: Eventos, Movimento, Aparência, Controle (sem clones), "tecla
  pressionada?", Operadores e Variáveis (22/12/2026). Ficam para depois:
  colisão ("tocando em"), clones, som e Meus blocos.
- **Encaixe de redondos e hexágonos mais folgado que o do Scratch** (os alunos
  erram a posição): vale o campo sob o mouse ou o que o bloco estiver
  encostando (`src/blocks/snap.ts`), e o campo acende em amarelo.
- **Variáveis**: só "para todos". O valor continua entre uma execução e outra
  (o ■ não devolve). Apagar uma variável apaga os blocos dela. No máximo
  `MAX_VARIABLES`. Durante a execução os valores não passam pelo store.
- **Sem física.** "Travar" vale só no editor: os scripts movem qualquer objeto.
- **Movimento**: 1 passo = 1 unidade. "gire ↻/↺" e "aponte" são em torno do
  eixo vertical; "gire no eixo" e "mude a rotação" giram em x, y ou z (mesmos
  graus do painel). "mova" anda sempre na horizontal. A
  "frente" é +Z (o lado que a câmera inicial vê); modelo que olha pra outro
  lado ganha `front` (graus) em `catalog/selection.json` (hoje nenhum precisa).
  Uma seta no chão mostra a frente do ator na aba Programar.
- **Execução**: 30 passos por segundo fixos (como o Scratch). A tela só é
  redesenhada nos passos em que algo mudou. Os scripts rodam no máximo
  `TICK_WORK_MS` por passo, e o que sobrar continua no passo seguinte (o PC
  fraco fica mais lento, mas não trava). A execução mexe direto nos
  `Object3D` e nunca grava no store (regra 6), nem no desfazer, nem no autosave.
- **Durante a execução, o teclado é todo dos scripts.** A câmera fica só no
  mouse. Blocos "câmera segue [objeto]" / "câmera solta". O ■ devolve a câmera.
- **Aparência**: "mude a cor para" tem o seletor do Scratch (Cor, Saturação,
  Brilho e conta-gotas; pedido do Gabriel em 18/12/2026, antes era só a
  paleta). Os modelos ficam tingidos, com o material em cache por modelo+cor.
  Não há "efeito cor".
- **Outro objeto** num bloco: "este objeto" (`self`), os já usados e
  "🎯 escolher no mundo". A referência é pelo id. Se o objeto for apagado, o
  bloco fica vermelho e não faz nada.
- **Desfazer**: na aba Programar, uma pilha por ator (`BLOCK_HISTORY_LIMIT`).
  O Ctrl+Z do mundo nunca mexe nos blocos. Apagar um objeto e desfazer
  devolve os blocos junto, e abrir um mundo novo e desfazer também.
- **Ctrl+D e Ctrl+C/V copiam os blocos.** "Este objeto" passa a ser a cópia.
- **Tetos** (`src/config.ts`): `BLOCKS_PER_ACTOR_MAX`, `MAX_THREADS`,
  `TICK_WORK_MS`. Se as arestas pesarem durante a execução, desligá-las
  enquanto o ▶ roda.
- **Editor de blocos feito por nós** (HTML/SVG), carregado só quando a
  criança abre a aba Programar. O formato salvo (`src/blocks/ast.ts`) não
  depende do editor. Se arrastar e encaixar não ficarem bons, o plano B é
  trocar só o editor pelo Blockly.
- **Formato**: no arquivo, cada objeto leva `scripts` (versão 2). Na memória,
  os scripts ficam em `scripts` no store, por id do objeto. As variáveis vão em
  `variables` no arquivo (versão 4). Ao abrir, o app **corta em silêncio** o
  que passar de `BLOCKS_PER_ACTOR_MAX` por objeto: mundo gerado por script tem
  que conferir isso.

## Pintura (decidido em 18/12/2026)

Pintura livre direto na peça 3D, no espírito da aba Fantasias do Scratch.
Plano e etapas no `BACKLOG.md`.

- **Terceira aba "Pintar"** (Construir / Programar / Pintar): abre a peça
  selecionada sozinha numa oficina, com a lista das peças já pintadas. Sem
  seleção: "clique numa peça pra pintar".
- **Toda peça** pode ser pintada: Formas, desenhadas e modelos do catálogo.
- **Ferramentas**: pincel (com tamanho), borracha, balde, conta-gotas,
  espelho (esquerda↔direita, começa desligado, com linha no meio) e desfazer.
  Paleta + "Minhas cores". Linha, formas e texto ficam para depois.
- **Balde**: enche enquanto a cor é a mesma e para em quinas (mais de 50°),
  então num bloco pinta uma face.
- **Mouse**: botão esquerdo na peça pinta. Gira com o botão direito,
  arrastando no fundo vazio (se o traço começou fora da peça) ou pelos botões
  Frente / Trás / Lados / Cima. Roda = zoom.
- A tinta vai **por cima das cores originais**, e a borracha devolve a cor
  original.
- **Uma pintura por peça** (sem várias fantasias por enquanto; o formato
  salvo deve permitir várias depois).
- **Pele de 512×512** por peça (em peças muito grandes o traço fica grosso),
  **teto de 50 pinturas diferentes** por mundo, com aviso amigável.
- **Ctrl+D e Ctrl+C/V copiam a pintura**; depois cada cópia é independente
  (na memória dividem a pele enquanto ninguém mexe).
- **Desfazer** separado por peça, como o dos blocos. O Ctrl+Z do mundo não
  apaga traços. Há um botão para apagar toda a pintura.
- Salva junto com o mundo e vai no arquivo exportado.
- Redimensionar estica a pintura. "mude a cor" (blocos) tinge por cima dela.
  Mudar os Cantos de uma forma desenhada avisa antes e apaga a pintura. Com
  o ▶ rodando não se pinta.
- **Formato** (versão 3): o arquivo tem `paints` (os pixels comprimidos, cada
  pele uma vez) e o objeto aponta pelo número. Na memória, `paints` no store,
  por id, como os `scripts`. **Só os pixels são salvos**: o recorte da pele é
  refeito ao abrir, então mudar `src/paint/atlas.ts` (ou a geometria de um
  modelo) embaralha a pintura salva. O teste "skin layout" acusa.

**Fase 2:** aba "buscar mais" no Poly Pizza via proxy serverless no Vercel
(chave da API nunca exposta no cliente; respeitar atribuição CC-BY).

## Catálogo

Modelos CC0 do Kenney em `public/models/<categoria>/`, com miniaturas em
`public/thumbs/` e índice em `src/catalog/catalog.json`. 73 modelos, 6 abas:
Natureza, Construções, Animais, Pessoas, Veículos, Objetos (+ Formas).
Escala: 1 unidade ≈ 1 metro (escala por pacote em `catalog/selection.json`,
com ajuste por modelo quando o pacote não tem tamanhos realistas).

Adicionar modelos, nunca editando o índice à mão:
1. Listar em `catalog/selection.json` (id, nome, `en`, aba, pacote, arquivo).
2. `npm run catalog:import -- <pasta com os pacotes extraídos>`: tira
   animações/esqueleto, junta pedaços do mesmo material (1 draw call), embute
   a textura do pacote e **recusa** modelo acima de 200 KB ou 3 mil triângulos,
   ou que custaria mais de 1 draw call no app (pedaços com textura separados).
3. `npm run dev` e abrir `/tools/thumbs.html`: gera miniaturas e o índice.
4. Medir no mundo de estresse (`/?medir&estresse`). Ele é o pior caso: 300
   modelos, os mais pesados e os com mais cores. Se o modelo novo for um dos 10
   maiores em triângulos ou tiver 3+ cores, incluir em `src/dev/stress.ts`.
