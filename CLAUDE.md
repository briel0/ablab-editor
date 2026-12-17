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
   geometria (cache do `useGLTF` + clone raso). Materiais das Parts vêm de um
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

## Backlog

O que fazer, em que ordem e as decisões tomadas ficam em `BACKLOG.md`. Olhe
lá antes de começar algo e atualize ao terminar (item vai para "Feito" com o
commit).

## Stack

Vite + TypeScript + React + React Three Fiber + Zustand. As alças de
mover/girar/escalar são nossas (`src/scene/Handles.tsx`), estilo Studio: por
fora do objeto, tamanho constante na tela, picking em espaço de tela.
Persistência: IndexedDB (`idb-keyval`) com autosave + exportar/importar `.json`.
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
  (gruda na grade), fecha no ponto verde ou Enter, mexe o mouse pra dar
  altura e clica. Vira uma Part `shape: 'sketch'` com `points` normalizados
  no quadrado unitário (o tamanho real fica no `scale`).
  **Estilo Fusion, mas só o simples** (regra mudada em 16/12/2026):
  esboço com linhas, retângulo, círculo, polígono e furos; operações que
  geram **uma peça só** (extrudar, afunilar, girar, arredondar cantos).
  Fora: operações entre objetos (somar/subtrair, CSG), curvas livres,
  cotas e restrições. Cada forma ≤ 3 mil triângulos; curvas em passos
  ≤ 15° (lisas no "Com arestas", que marca a partir de 30°).

**Fora da v1:** seleção múltipla/agrupar, Explorer, vários
mundos, modo Play, comportamentos/scripts.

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
   a textura do pacote e **recusa** modelo acima de 200 KB ou 3 mil triângulos.
3. `npm run dev` e abrir `/tools/thumbs.html`: gera miniaturas e o índice.
4. Medir no mundo de estresse (`/?medir&estresse`), que usa todos os modelos.
