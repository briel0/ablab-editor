# 🧪 AbLab3D

**A free 3D world builder for kids that runs in the browser, even on slow school computers.**

### [▶ Try it now](https://ablab-eight.vercel.app)

No install, no account, no ads.

> 🇧🇷 **Em português:** o AbLab3D é um editor 3D gratuito para crianças de 9 a 12 anos, feito para rodar bem em PC fraco de escola. Ele abre em português se o seu navegador estiver em português, e o botão 🌐 troca o idioma. Issues e PRs em português são bem-vindos!

## What is it?

AbLab3D lets kids aged 9–12 build 3D worlds on their own with a mouse and keyboard. It combines ideas from tools they may meet later:

- 🧰 **A toolbox of ready-made models**, inspired by Roblox Studio: search, then click or drag into the world
- ✏️ **2D sketches that become 3D shapes**, like a much simpler Fusion
- 📏 **Live measurements** while you move, rotate and scale, like Tinkercad

## Features

- **Draw your own shapes:** use Lines, Rectangle, Circle or Polygon, combine them with **Join** or **Hole**, then **Give height**
- **Rounded corners** on the shapes you draw
- **Snap to grid**, line objects up, and type exact positions and sizes
- **"With edges" view** to see the outline of every shape
- **Autosave** in the browser, plus save and open worlds as `.json` files
- **English and Brazilian Portuguese**, chosen from the browser language

## Built for slow computers

Many schools have computers with 4 GB of RAM, a Celeron or Chromebook processor, and integrated graphics. That is our target machine, so **performance comes before visual effects**. The editor only draws a new frame when something changes.

## For teachers

- **Nothing to set up:** open the link and start building.
- **Worlds stay on the computer.** They are saved in that browser, not on a server.
- **On shared computers,** ask students to click **💾 Save** to download their world. They can load it later with **📂 Open**.

Used it in class? [Tell us how it went](https://github.com/briel0/ablab-editor/issues). Please leave out student names, photos and other personal details.

## Controls

| Action | How |
|---|---|
| Orbit the camera | Right-click + drag |
| Pan the camera | Press the mouse wheel + drag |
| Zoom | Mouse wheel |
| Move around / up and down | `W` `A` `S` `D` / `Q` `E` |
| Focus on the selected object | `F` |
| Reset the camera | `H` |
| Select, Move, Rotate, Scale, Draw | `1` `2` `3` `4` `5` |
| Keep proportions while scaling | Hold `Shift` |
| Line up with another object | `L` |
| Duplicate / delete | `Ctrl+D` / `Delete` |
| Copy / cut / paste | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| Undo / redo | `Ctrl+Z` / `Ctrl+Y` |

**While drawing:** `L` Lines, `R` Rectangle, `C` Circle, `P` Polygon, `Enter` to close the shape or give it height, `Backspace` to undo a step, `Esc` to go back.

## Run it locally

You need [Git](https://git-scm.com) and a recent LTS version of [Node.js](https://nodejs.org).

```sh
git clone https://github.com/briel0/ablab-editor.git
cd ablab-editor
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Checks types and builds to `dist/` |
| `npm run lint` | Runs the linter |

## Tech stack

- [Vite](https://vite.dev), [TypeScript](https://www.typescriptlang.org) and [React](https://react.dev)
- [React Three Fiber](https://r3f.docs.pmnd.rs) and [three.js](https://threejs.org) for 3D
- [Zustand](https://zustand.docs.pmnd.rs) for state
- IndexedDB, through [idb-keyval](https://github.com/jakearchibald/idb-keyval), for saved worlds
- [polygon-clipping](https://github.com/mfogel/polygon-clipping) for Join and Hole

## Privacy

AbLab3D is made for children, so it collects as little as possible: no accounts, no cookies and no ads. The hosted site counts visits with cookie-free [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy). We never collect names or the worlds kids create.

## Contributing

Developers, teachers, translators and designers are all welcome. Start with **[CONTRIBUTING.md](CONTRIBUTING.md)**, which includes ideas for a first pull request.

## Support the project

AbLab3D is free. If it helps you or your students, you can:

- ⭐ Star this repository
- 📣 Share it with a teacher
- 🐛 [Report a bug or suggest an idea](https://github.com/briel0/ablab-editor/issues)
<!-- Replace YOUR_LINK_HERE and uncomment the next line:
- 💛 [Make a donation](YOUR_LINK_HERE)
-->

## License and credits

The code is available under the [MIT License](LICENSE), created by **Gabriel Abreu**. The 3D models are CC0, and their sources are listed in [catalog/CREDITS.md](catalog/CREDITS.md).

AbLab3D is an independent project. It is not affiliated with or endorsed by Roblox or Autodesk.
