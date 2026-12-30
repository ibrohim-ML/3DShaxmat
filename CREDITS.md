# Credits and licences

The game's own code, statues, hall, sounds and interface were made for this project and are covered by the [MIT licence](LICENSE).
The files below belong to other people and keep their own licences.

| What | Where in this repository | Source | Licence |
|---|---|---|---|
| Stockfish 19 lite, the computer opponent | `public/engine/` | [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js), npm package `stockfish` 19.0.2 | GPL-3.0, full text in [`Copying.txt`](public/engine/Copying.txt) |
| Castle Brick 01, the wall texture | `public/textures/` | [Poly Haven](https://polyhaven.com/a/castle_brick_01) | CC0 |
| Cinzel, Cormorant Garamond | npm packages `@fontsource/*` | [Fontsource](https://fontsource.org) | SIL OFL 1.1 |
| three.js, postprocessing, chess.js, Rapier | npm packages | see `package.json` | MIT, Zlib, BSD-2-Clause, Apache-2.0 |
| GSAP | npm package `gsap` | [gsap.com](https://gsap.com) | [GSAP standard licence](https://gsap.com/standard-license), free of charge |

Stockfish runs as a separate program in its own web worker. The game talks to it only through UCI text commands, and its files are unchanged.

Every build also writes `licences.txt`, which holds the full licence texts of the bundled libraries.
