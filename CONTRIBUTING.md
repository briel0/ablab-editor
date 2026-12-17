# Contributing to AbLab3D

Thanks for helping kids build 3D worlds! Code, translations, bug reports and classroom feedback are all useful.

Issues and pull requests are welcome in **English or Portuguese**. Some code comments and internal docs are in Portuguese, so ask if anything is unclear.

## Get started

You need a recent LTS version of [Node.js](https://nodejs.org).

```sh
git clone https://github.com/briel0/ablab-editor.git
cd ablab-editor
npm install
npm run dev     # http://localhost:5173
```

If you plan to open a pull request, fork the repository first and clone your fork.

| Where | What |
|---|---|
| `src/scene/` | 3D view, camera, handles and drawing tool |
| `src/ui/` | Toolbar, toolbox and properties panel |
| `src/store.ts`, `src/actions.ts` | App state and actions |
| `src/i18n.ts`, `src/i18n.en.ts` | Languages |
| `catalog/`, `src/catalog/` | 3D model catalog |
| `BACKLOG.md` | Plans and past decisions (in Portuguese) |

**For anything bigger than a small fix, please open an issue first.** We keep the scope small on purpose, and we don't want you to spend time on something that won't fit.

## Performance rules

Our target is a school computer with 4 GB of RAM, a Celeron or Chromebook processor, and integrated graphics. **If a feature makes the editor slow there, we can't merge it, even if it looks great.**

### Rendering

- Keep `frameloop="demand"`. Code that changes the scene outside React must call `invalidate()`.
- Keep `dpr` at `[1, 1.5]`.
- No dynamic shadows, post-processing or antialiasing.
- Share geometries and materials between objects.
- Don't set React state on every frame. During a drag, change the `Object3D` directly and save to the store on release.
- Use narrow Zustand selectors. Never subscribe to the whole store.

### Limits

| Item | Maximum |
|---|---|
| Objects in a world | 300 |
| Draw calls | 400 |
| Triangles in the scene | 300,000 |
| Each GLB model | 200 KB and 3,000 triangles |
| Initial JavaScript (gzip) | 350 KB |

We are currently slightly over the JavaScript limit, so please avoid new dependencies. Changes that make the bundle smaller are very welcome.

## Measure your change

Do this for any change that affects the scene, the models or rendering. The tools only work with `npm run dev`.

- [`/?medir`](http://localhost:5173/?medir) shows FPS, draw calls and triangles for your own world.
- [`/?medir&estresse`](http://localhost:5173/?medir&estresse) loads a 300-object stress world. It does not overwrite your saved world.

(*Medir* means "measure" and *estresse* means "stress".)

1. Set the browser viewport to **1366×768**.
2. In Chrome DevTools, open **Performance** and set CPU throttling to **6× slowdown**.
3. Open `/?medir&estresse` on the `main` branch.
4. Click **"Girar 10 s"** ("Spin for 10 s") and don't touch anything until it finishes.
5. Repeat on your branch, with the same computer and settings.
6. If you changed shapes or edges, measure again in the **With edges** view.

| Check | Target |
|---|---|
| p95 frame time | ≤ 33 ms |
| Worst frame | ≤ 50 ms |
| Frames drawn while nothing moves | 0 |

CPU throttling does not simulate a slow graphics card, so draw calls and triangles matter even when the FPS looks good. If you can test on a real low-end laptop or Chromebook, tell us the model and the results.

## Ideas for a first pull request

- 🌍 **Improve the translations.** Make the English text clearer for a 9-year-old.
- 🗣️ **Add a language.** `src/i18n.ts` currently supports only Portuguese and English, so open an issue first and we'll plan it together. Each language should load only when it is used.
- ♿ **Improve accessibility.** Keyboard navigation, visible focus, contrast and screen reader labels are good places to start.
- ⚡ **Make it faster.** Reduce the initial JavaScript or the number of draw calls, and include before and after numbers.
- 🐛 **Fix a bug,** or report one with clear steps to reproduce it.
- 🍎 **Share classroom feedback.** Tell us where students got stuck. No code needed.

### Adding interface text

Write the Portuguese text with `t('...')` and add its English version to `src/i18n.en.ts`. The build fails if the translation is missing. Not confident in Portuguese? Do your best and mention it in the pull request.

### Adding 3D models

Models must be **CC0**, low-poly and suitable for children. Don't edit `src/catalog/catalog.json` by hand:

1. Add the pack and models to `catalog/selection.json`.
2. Run `npm run catalog:import -- <folder with the extracted packs>`.
3. With `npm run dev` running, open http://localhost:5173/tools/thumbs.html to generate the thumbnails and catalog.
4. Credit the source in `catalog/CREDITS.md`.
5. Measure with `/?medir&estresse`.

## Children's privacy

AbLab3D is used by children and follows the principles of Brazil's data protection law, the **LGPD**. These rules apply to every contribution:

- **Never collect data that could identify a child,** including names, emails, photos, locations, device IDs or the content of their worlds.
- **Don't add** cookies, ads, accounts, trackers or fingerprinting.
- **Don't add requests to third-party services** without discussing them in an issue first. This includes fonts, CDNs and embeds.
- **Keep worlds on the user's device.**
- **Usage events go through `track()`** in `src/analytics.ts`, which sends nothing today. Please don't connect it to a service.

The hosted site uses cookie-free Vercel Web Analytics to count visits, and nothing more should be added to it.

**In issues and pull requests, never post students' names, faces, voices or school details.** Check your screenshots and videos too.

## Before you open a pull request

- [ ] `npm run lint` and `npm run build` pass
- [ ] I tried the change in the browser
- [ ] New text is in Portuguese and English
- [ ] I included before and after measurements, if the change affects performance
- [ ] The change follows the privacy rules above

Keep each pull request focused on one thing, explain **why** the change helps, and add a screenshot if it is visible.

Write commit messages in English using [Conventional Commits](https://www.conventionalcommits.org), for example `fix(ui): improve button contrast`.

By contributing, you agree that your work will be released under the project's [MIT License](LICENSE).

Thank you! 💛
