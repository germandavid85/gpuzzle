# 🚗 Gridlock Getaway

A cozy 3D parking-lot puzzle game built with **three.js**. It has two modes: a falling-block mode where traffic never stops, and a classic mode where you untangle a jammed lot.

**▶ Play it: https://germandavid85.github.io/gpuzzle/**

Two ways to play:

## 🚦 Rush Hour (new)

The parking lot meets falling blocks. Cars keep rolling in through the entrance and roll down the lot until they hit the bottom or something already parked.

![Rush Hour mode](docs/screenshot-rush.png)

| Control | Touch | Keyboard |
| --- | --- | --- |
| Steer | ◀ ▶ or drag on the board | ← → |
| Turn | ⟳ or tap the board | ↑ (Z turns the other way) |
| Roll faster | ⬇ (hold) | ↓ |
| Park right now | ⤓ or flick down | Space |

- **Fill a whole row** and every vehicle touching it gets towed away. Everything above settles down and can set off a **chain** for bonus points.
- **Tap a parked car** to drive it out if its path is clear. This costs an **exit ticket 🎟️**, and you earn one for each row you clear. Bumping something wastes the ticket, and the entrance is one-way.
- 🪝 **Tow trucks** arrive now and then and haul away whatever they land on.
- 🚧 **Roadworks** start at level 3: a row of cones with a single gap pushes the whole lot up from below.
- Every 6 rows the level goes up, traffic gets faster and the area changes. When the lot overflows the run ends, and your best score is saved.

## 🧩 Classic Lots

![Classic mode, seaside level](docs/screenshot-suburbs.png)

The original puzzle mode: an endless series of jammed lots to untangle.

| Action | What happens |
| --- | --- |
| 👆 **Tap** a car | It drives forward (headlights mark the front) |
| 👉 **Swipe** backwards on a car | It reverses out instead |
| 🚚 Trucks | Three spaces long and **can't reverse**. The roof chevrons point the only way they can go |
| 🛺 Microcars | Tiny one-space bubble cars |
| 🌳🚧 Trees and cones | They never move |
| 🐈 Stray cats | Tap them to shoo them to another empty space |
| 💥 Bumps | Driving into something costs a ❤️. Three bumps and you're gridlocked |

A car with a clear path drives onto the ring road, goes round to the exit, and leaves through the barrier gate.

Each cleared lot earns **coins** (more for more hearts left), which you can spend on:

- 💡 **Hint** (🪙5): an arrow shows a car that can leave right now
- 🏗️ **Crane** (🪙25): lift any car straight out of the lot
- ❤️ **Keep going** (🪙20): get one more heart after getting gridlocked


## Features

- **Endless levels with a real difficulty curve.** Levels are generated from a seed and are always solvable: a vehicle is only placed if it has a way out given the vehicles already there. A refinement pass then shuffles vehicles around (relocate, rotate, add, remove) to make chains of cars that must leave in a set order, while keeping the lot solvable. The target chain length rises with the level: about 4 rounds of clearing early on, 11 or more after level 20, with only a few cars free at the start. Each level is labelled **Easy → Medium → Hard → Expert → Brutal** in the HUD.
- **Five areas** that change every 5 levels: Sunny Suburbs, Seaside Boardwalk, Autumn Avenue (falling leaves), Snowy Plaza (snowfall), and Neon Nights (glowing lamps and fireflies).
- **All visuals built in code:** low-poly cars, trucks, cats, trees, a working exit barrier, confetti, exhaust puffs and impact sparks. There are no model files.
- **Synthesized sound effects** using WebAudio (engine, honk, bump, meow, crane, win jingle). There are no audio files.
- Works with touch and mouse, and the camera fits the lot to any screen size.
- Progress, stars and coins are saved in `localStorage`.

<p align="center"><img src="docs/screenshot-mobile.png" width="300" alt="Mobile view, autumn level"> <img src="docs/screenshot-snow.png" width="480" alt="Snowy level"></p>

## Development

```bash
npm install
npm run dev      # local dev server
npm test         # checks 120 Classic levels (in bounds, no overlaps, solvable, deterministic, difficulty ramps up) and the Rush Hour board rules
npm run build    # production build into dist/
```

Every push to `main` is deployed to GitHub Pages by `.github/workflows/deploy.yml`.

### Code layout

- `src/levels.js`: Classic level generation, path scanning and the solver. Plain JS with no three.js, so it can be unit tested.
- `src/rushLogic.js`: Rush Hour board rules (falling, turning, row clears, rigid-body settling, roadworks). Also plain JS and unit tested.
- `src/rush.js`: the Rush Hour mode (spawning, controls, scoring, tickets, tow trucks, game over).
- `src/models.js`: procedural low-poly models, themes and the environment.
- `src/game.js`: game loop, input, animation, power-ups and UI panels.
- `src/audio.js`: synthesized sound effects.

Classic keyboard shortcuts: `R` restarts, `H` shows a hint. `Esc` (or `P` in Rush Hour) opens the menu and pauses.
