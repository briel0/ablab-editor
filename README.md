# 🧪 AbLab

Editor 3D no navegador inspirado na caixa de ferramentas do Roblox Studio,
feito para crianças de 9 a 12 anos montarem mundos com modelos prontos e
peças básicas. Prioridade máxima: rodar bem em PC fraco de escola.

## Rodar

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # gera dist/
```

## Controles

| Ação | Como |
|---|---|
| Girar em volta | botão direito + arrastar |
| Mover a câmera de lado | roda apertada + arrastar |
| Zoom | roda do mouse |
| Andar / subir e descer | W A S D / Q E |
| Focar no selecionado | F |
| Ferramentas | 1 Selecionar · 2 Mover · 3 Girar · 4 Escalar · 5 Desenhar |
| Escalar mantendo a proporção | Shift + puxar a bolinha |
| Duplicar / apagar | Ctrl+D / Delete |
| Copiar / recortar / colar (no mesmo lugar) | Ctrl+C / Ctrl+X / Ctrl+V |
| Desfazer / refazer | Ctrl+Z / Ctrl+Y |

O mundo é salvo sozinho no navegador; **💾 Salvar** baixa um arquivo `.json`
e **📂 Abrir** carrega um.

## Adicionar modelos ao catálogo

1. Baixe um pacote CC0 (ex.: kenney.nl) e extraia numa pasta fora do projeto.
2. Adicione o pacote em `packs` e os modelos em `models` no
   `catalog/selection.json`.
3. `npm run catalog:import -- <pasta com os pacotes extraídos>`
4. Com `npm run dev` rodando, abra http://localhost:5173/tools/thumbs.html
   para gerar as miniaturas e o `src/catalog/catalog.json`.

Site: https://ablab-eight.vercel.app

Créditos dos modelos em [`catalog/CREDITS.md`](catalog/CREDITS.md).
