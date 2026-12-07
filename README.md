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

- **Endless levels.** Levels are generated from a seed and get bigger and busier as you go. The generator only places a vehicle if it would have a way out given the vehicles already placed, so every lot is guaranteed solvable. A greedy solver then scores the candidate layouts and keeps the trickiest one.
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
npm test         # validates 120 generated levels: in bounds, no overlaps, solvable, deterministic
npm run build    # production build into dist/
```

Every push to `main` is deployed to GitHub Pages by `.github/workflows/deploy.yml`.

### Code layout

- `src/levels.js`: level generation, path scanning and the solver. Plain JS with no three.js, so it can be unit tested.
- `src/models.js`: procedural low-poly models, themes and the environment.
- `src/game.js`: game loop, input, animation, power-ups and UI panels.
- `src/audio.js`: synthesized sound effects.

Keyboard shortcuts: `R` restarts, `H` shows a hint, `Esc` opens the menu.
