# AbLab

Editor 3D web inspirado no Roblox Studio, com uma "caixa de ferramentas" de
modelos 3D. Público: crianças de 9–12 anos usando sozinhas, mouse + teclado.
Interface 100% em português, estilo "Studio simplificado".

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
9. Antes de adicionar qualquer recurso, perguntar: "isso roda num PC de escola
   de 10 anos atrás?". Medir (FPS, draw calls via `renderer.info`) quando em
   dúvida.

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
- Caixa de ferramentas: categorias + miniaturas + busca + arrastar pro mundo.
- Parts: bloco, esfera, cilindro, cunha, com paleta de cores.
- Propriedades: nome, cor (Parts), travar (Anchored).
- Baseplate inicial. Um mundo salvo por navegador.
- Números ao vivo estilo Tinkercad durante mover/girar/escalar (etiqueta
  flutuante escrita direto no DOM) + posição/rotação/tamanho editáveis no
  painel (digita e Enter; setas ↑↓ ajustam; vírgula ou ponto). Escalar com
  Shift mantém a proporção (base continua no chão). Rotação usa ordem Euler `YXZ`.

- ✏️ Desenhar (tecla 5): clica pontos no chão ou no topo de um objeto
  (gruda na grade), fecha no ponto verde ou Enter, mexe o mouse pra dar
  altura e clica. Vira uma Part `shape: 'sketch'` com `points` normalizados
  no quadrado unitário (o tamanho real fica no `scale`). **Só o simples:**
  só linhas retas, sem curvas, sem furos, sem somar/subtrair formas (CSG).

**Fora da v1:** seleção múltipla/agrupar, Explorer, vários
mundos, modo Play, comportamentos/scripts.

**Fase 2:** aba "buscar mais" no Poly Pizza via proxy serverless no Vercel
(chave da API nunca exposta no cliente; respeitar atribuição CC-BY).

## Catálogo

Modelos CC0 (Kenney, Quaternius) em `public/models/<categoria>/`, com
miniaturas em `public/thumbs/` e índice em `src/catalog/catalog.json`.
~60 modelos na v1, 6 categorias: Natureza, Casas, Móveis, Veículos,
Pessoas e Animais, Objetos. Adicionar modelos = rodar o script do pipeline,
nunca editar o índice à mão.
