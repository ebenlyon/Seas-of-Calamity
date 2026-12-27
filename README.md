# The Seas of Calamity

An undersea, asymmetric 4X board game for two to four players, and an aquatic sister to *Critters of Calamity*. Four drowned powers fight over five depths of ocean. The first to 30 Authority wins.

![The board in the middle of a game](docs/images/board.jpg)

You can play against computer opponents, or pass one screen between two to four people.

## Play it on Windows

Download **[SeasOfCalamityLauncher.exe](https://github.com/ebenlyon/Seas-of-Calamity/releases/latest/download/SeasOfCalamityLauncher.exe)** and open it. It installs the game, keeps it up to date and starts it. The game itself works without an internet connection.

The first time, Windows may say "Windows protected your PC", because the launcher isn't signed. Choose **More info**, then **Run anyway**.

## Publish a patch

Every launcher looks for the newest [release](https://github.com/ebenlyon/Seas-of-Calamity/releases) when it opens. There are two ways to make one:

- **On GitHub:** open **Actions > Release > Run workflow**, type what changed and press the button. This publishes whatever is on `main`.
- **From the code:** run `npm run patch -- "What changed"`, commit, and push to `main`.

Both add a version to the top of [`patchnotes.txt`](patchnotes.txt), which is also what the launcher's Patch Notes button shows. GitHub then builds the game, tries installing, playing and updating it on a Windows computer, and publishes it. That takes several minutes. If a step fails, nothing is published and players keep the version they have.

Games in progress are kept through a patch. A saved game is replayed from its choices, so one from before a change in `src/engine` may not continue the same way. The title screen says so.

If you change the launcher itself, raise `<Version>` in [`desktop/launcher/Launcher.csproj`](desktop/launcher/Launcher.csproj) too. Players' launchers then replace themselves.

## Run it in a browser

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Then open the address it prints. `npm run build` makes a single file, `dist/index.html`, that you can open directly, send to a friend or put on any web host.

To put it online with GitHub Pages, open **Settings > Pages** in this repository and set the source to **GitHub Actions**. The next push to `main` publishes it.

## What's in it

- A round, 284-hex 3D map that steps down like a bathtub, with open water above it
- Four factions, each with five unlockable units, a building, a leader and a 12-card shop deck
- 32 creatures, 48 faction cards and 10 relics
- Commands given one at a time in full view, lane battles without dice, reinforcements, secret pledges, ruins, sunken caches, coral, lures and every other rule in the design
- Computer players at three levels
- Saving after every choice, undo until loot, pledges or hidden cards are involved, and in-game rules

![A battle in three lanes](docs/images/battle.jpg)

![The gallery](docs/images/gallery.jpg)

## Changing the rules

Costs, unit stats, card texts and scoring numbers are all in [`src/engine/data.ts`](src/engine/data.ts). `RULES` holds the main numbers, `UNITS` the creatures and `CARDS` the shops, and `COMMANDS`, `ROLES` and `PLEDGES` the battle system. Some card effects also have code in [`src/engine/game.ts`](src/engine/game.ts), and battles are played out in [`src/engine/standoff.ts`](src/engine/standoff.ts). The map's rings are at the top of [`src/engine/map.ts`](src/engine/map.ts).

After changing something, let the computer play a batch of games and report who wins:

```
npm run simulate -- 20 4 storm
npm run simulate -- 20 4 storm hitAndRun=2 dominionMin=4
```

What the first batches showed is in [docs/balance.md](docs/balance.md).

## Models and cards as files

- [`assets/models`](assets/models): every creature, leader, building, relic and piece of scenery as `.glb`, with colors stored on the vertices. Blender opens them directly, and Unity can import them with its glTFast package.
- [`assets/cards`](assets/cards): all 48 shop cards, the units, relics, Commands and card backs at 63 x 88 mm and 300 dpi.

Both are made from the code. Rebuild them with `npm run dev` running and `CHROME=/path/to/chrome node scripts/export.mjs http://localhost:5173`.

## How the code is laid out

| Folder | What it does |
| --- | --- |
| `src/engine` | The rules, with no graphics. A seed and a list of choices replays any game exactly. |
| `src/ai` | The computer players |
| `src/view` | The 3D board and models |
| `src/ui` | Menus, panels, cards and sound |
| `desktop` | The Windows launcher, the game's window, and the scripts that build and try them |
| `tests` | Rule checks, and whole games checked for broken rules after every event |

`npm test` runs the checks.
