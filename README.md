# 🚗 Gridlock Getaway

A cozy 3D parking-lot escape puzzle built with **three.js**. The lot is jammed: get every vehicle out without causing a fender-bender.

**▶ Play it: https://germandavid85.github.io/gpuzzle/**

![Gridlock Getaway, seaside level](docs/screenshot-suburbs.png)

## How to play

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
npm test         # validates 120 generated levels: in bounds, no overlaps, solvable, deterministic, difficulty ramps up
npm run build    # production build into dist/
```

Every push to `main` is deployed to GitHub Pages by `.github/workflows/deploy.yml`.

### Code layout

- `src/levels.js`: level generation, path scanning and the solver. Plain JS with no three.js, so it can be unit tested.
- `src/models.js`: procedural low-poly models, themes and the environment.
- `src/game.js`: game loop, input, animation, power-ups and UI panels.
- `src/audio.js`: synthesized sound effects.

Keyboard shortcuts: `R` restarts, `H` shows a hint, `Esc` opens the menu.
