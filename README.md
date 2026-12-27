# The Seas of Calamity

An undersea, asymmetric 4X board game for two to four players, and an aquatic sister to *Critters of Calamity*. Four drowned powers fight over five depths of ocean. The first to 30 Authority wins.

![The board in the middle of a game](docs/images/board.jpg)

It runs in a web browser. You can play against computer opponents, or pass one screen between two to four people.

## Play it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Then open the address it prints. `npm run build` makes a single file, `dist/index.html`, that you can open directly, send to a friend or put on any web host.

To put it online with GitHub Pages, open **Settings > Pages** in this repository and set the source to **GitHub Actions**. The next push to `main` publishes it.

## What's in it

- A 74-hex 3D map with a stepped seafloor and open water above it
- Four factions, each with five unlockable units, a building, a leader and a 12-card shop deck
- 32 creatures, 48 faction cards and 10 relics
- Timed secret orders, battles, ruins, sunken caches, coral, lures and every other rule in the design
- Computer players at three levels
- Saving after every choice, undo until dice or hidden cards are involved, and in-game rules

![The gallery](docs/images/gallery.jpg)

## Changing the rules

Costs, unit stats, card texts and scoring numbers are all in [`src/engine/data.ts`](src/engine/data.ts). `RULES` holds the main numbers, `UNITS` the creatures and `CARDS` the shops. Some card effects also have code in [`src/engine/game.ts`](src/engine/game.ts).

After changing something, let the computer play a batch of games and report who wins:

```
npm run simulate -- 20 4 storm
npm run simulate -- 20 4 storm hitAndRun=3 glowAuthority=2
```

What the first batches showed is in [docs/balance.md](docs/balance.md).

## Models and cards as files

- [`assets/models`](assets/models): every creature, leader, building, relic and piece of scenery as `.glb`, with colors stored on the vertices. Blender opens them directly, and Unity can import them with its glTFast package.
- [`assets/cards`](assets/cards): all 48 shop cards, the units, relics, orders and card backs at 63 x 88 mm and 300 dpi.

Both are made from the code. Rebuild them with `npm run dev` running and `CHROME=/path/to/chrome node scripts/export.mjs http://localhost:5173`.

## How the code is laid out

| Folder | What it does |
| --- | --- |
| `src/engine` | The rules, with no graphics. A seed and a list of choices replays any game exactly. |
| `src/ai` | The computer players |
| `src/view` | The 3D board and models |
| `src/ui` | Menus, panels, cards and sound |
| `tests` | Rule checks, and whole games checked for broken rules after every event |

`npm test` runs the checks.
