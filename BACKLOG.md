# Backlog do AbLab3D

Lista viva do que fazer. Antes de começar algo, olhe aqui. Ao terminar, mova o
item para **Feito** com o commit. Cada item guarda a frase original (das
crianças ou do professor) e a aula de onde veio.

Regra de sempre: **desempenho em máquina fraca vem primeiro** (ver CLAUDE.md).
Item que estoura o orçamento de desempenho não entra, por mais pedido que seja.

---

## Agora

1. **Tamanho do JS inicial** (353,5 KB > 350 KB): já estava em 352,5 KB antes
   da aula 1. Investigar o que pesa no bundle antes de subir o teto ou cortar
   algo.

2. **Catálogo novo** (aula 1, 16/12/2026). Pedidos:
   - "Arbusto grandão"
   - "Aba de animais"
   - "Mais variedade"
   - "Casa, janela, geladeira, coisas de dentro da casa (Aba de construções)"
   - "Pessoas, bonecos (personalização)": por enquanto só os modelos;
     personalizar boneco fica em **Depois**.
   - "Árvore com neve"
   - Fonte: pacotes CC0 do Kenney e do Quaternius, sempre pelo script do
     pipeline (`npm run catalog:import`), nunca editando o índice à mão.
   - Hoje há 16 modelos; a meta da v1 é ~60.
   - Cada modelo: ≤ 200 KB e ≤ 3 mil triângulos.
   - Abas decididas (16/12/2026): Natureza, Construções (casa + coisas de
     dentro), Animais, Pessoas, Veículos, Objetos (+ Parts). "Casas" e
     "Móveis" viram "Construções"; "Pessoas e Animais" se separa em duas.
     Hoje só Natureza (12) e Objetos (4) têm modelos.
   - Meta: ~10 modelos por aba.
   - "Arbusto grandão": já existe um Arbusto. Ver se a criança só não sabia
     usar o Escalar; talvez baste um arbusto maior *e* mostrar o Escalar.
   - **Ao terminar: medir de novo** no mundo de estresse (que usa todos os
     modelos do catálogo), também no modo "Com arestas". Se passar de 400 draw
     calls, ver "Otimizações possíveis".

## Próximos

3. **Formas arredondadas no Desenhar** (aula 1: "Formas arredondadas no desenhar")
   - Proposta: opção "arredondar cantos" (cada canto vira um arco de poucos
     segmentos retos). Barato e leve.
   - Curvas livres com o mouse: caras e difíceis para 9–12 anos; fora por ora.
   - Em aberto: aprovar a mudança da regra "só linhas retas" no CLAUDE.md.

4. **Linhas de referência 3D** (aula 1: "Linhas de referência 3D")
   - Em aberto: o que é? Tracejado do objeto até o chão enquanto move (estilo
     Tinkercad)? Eixos X/Y/Z fixos no mundo? Outra coisa?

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

- **Juntar as cores de cada modelo ao carregar** (`src/scene/models.ts`): cada
  material vira cor nos vértices, 1 material só → 1 draw call por modelo (2 no
  "Com arestas"). Feito no navegador, uma vez por tipo de modelo: o arquivo
  baixado não cresce e vale para todo modelo novo. ~2 KB a mais de JS.
  Atenção: atrapalha o "pintar partes do objeto" (item de **Depois**), que
  precisa saber qual pedaço é qual; guardar o número do pedaço junto.
  (Gravar as cores no script de importação também funciona, mas aumenta o
  tamanho dos arquivos para baixar.)
- **Limite de cores por modelo** no pipeline (ex.: no máximo 3): o professor
  não quer por enquanto, porque limita os modelos que podem entrar.
- "Juntar malhas por material" **não serve**: os modelos já são 1 malha só.

## Depois (fora da v1)

- **Instancing** (regra 4 do CLAUDE.md): só quando a medição mostrar que
  juntar malhas não basta. Mexe na seleção e nas alças: fazer em branch + PR
  com preview.

7. **Selecionar com o quadradinho do mouse** (aula 1). Precisa de seleção
   múltipla (mover, apagar, copiar vários de uma vez). Trabalho médio/grande.
8. **Pintar o objeto, tipo a aba fantasias do Scratch** (aula 1). Em aberto:
   pintar partes do modelo com cores diferentes, ou desenhar textura? As duas
   são pesadas; cores por parte é a mais viável.
9. **Personalizar pessoas/bonecos** (aula 1, parte de "Pessoas, bonecos (personalização)").
10. **Servidorzinho, ambiente pra todo mundo andar junto** (aula 1). Outro
    produto: multijogador, servidor, moderação, LGPD com crianças. Bem mais tarde.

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
- **Contorno no lugar do blocão** `0d0a240` ("Aparece um blocão enquanto o objeto não
  carrega"): caixa de linhas brancas finas até o modelo chegar.
- **Cores mais vivas** `7fe729b` ("Cores muito desbotadas"): tone mapping desligado,
  luzes e grade reajustadas. Modos de cor: ver item 5.

Desempenho (16/12/2026):

- **Ferramentas de medição** `d4f3417`: painel `/?medir` e mundo de estresse
  `/?estresse`, só no modo dev. Ficha técnica e orçamento no CLAUDE.md.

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
