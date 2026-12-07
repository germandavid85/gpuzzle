// Pure level logic (no three.js) so it can be unit-tested in Node.
// Grid coordinates: x = column (0..w-1, grows east / +X), y = row (0..h-1, grows south / +Z).

export const DIRS = [
  [0, -1], // 0 North
  [1, 0], // 1 East
  [0, 1], // 2 South
  [-1, 0], // 3 West
];

export const LENGTHS = { micro: 1, car: 2, truck: 3 };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cells covered by a vehicle. (x, y) is the head (front) cell; the body trails behind. */
export function carCells(car) {
  const [dx, dy] = DIRS[car.dir];
  const out = [];
  for (let i = 0; i < car.len; i++) out.push([car.x - dx * i, car.y - dy * i]);
  return out;
}

export function canReverse(car) {
  return car.type !== 'truck';
}

/**
 * Scan from the vehicle's front (sign = +1) or rear (sign = -1) towards the lot edge.
 * Returns { clear, dist, hit } where dist = free cells before the edge / obstacle.
 */
export function scanPath(w, h, car, sign, isBlocked) {
  const d = sign > 0 ? car.dir : (car.dir + 2) % 4;
  const [dx, dy] = DIRS[d];
  let sx = car.x;
  let sy = car.y;
  if (sign < 0) {
    const [fx, fy] = DIRS[car.dir];
    sx = car.x - fx * (car.len - 1);
    sy = car.y - fy * (car.len - 1);
  }
  for (let k = 1; ; k++) {
    const nx = sx + dx * k;
    const ny = sy + dy * k;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) return { clear: true, dist: k - 1, hit: null, dir: d };
    if (isBlocked(nx, ny)) return { clear: false, dist: k - 1, hit: [nx, ny], dir: d };
  }
}

export function levelParams(n) {
  const w = Math.min(4 + Math.floor((n - 1) / 5), 8);
  const h = Math.min(w + (n > 1 ? 1 : 0) + (n >= 16 ? 1 : 0), 10);
  return {
    w,
    h,
    density: Math.min(0.55 + n * 0.02, 0.85),
    // How many candidate placements are compared for every vehicle. Higher = the generator
    // works harder at building long chains of vehicles that block each other.
    pressure: n < 3 ? 1 : Math.min(2 + Math.floor(n * 0.9), 28),
    attempts: n < 6 ? 8 : 3,
    // Local-search refinement steps applied to the best generated layout.
    refine: n < 3 ? 0 : Math.min(150 + n * 45, 1800),
    // Difficulty curve: how long the chain of "this car must leave before that one" should be,
    // and how many vehicles should be able to leave straight away.
    targetLayers: Math.min(3 + Math.round(n * 0.3), 14),
    minFree: n < 10 ? 3 : n < 25 ? 2 : 1,
    truck: n >= 4 ? Math.min(0.14 + (n - 4) * 0.012, 0.3) : 0,
    micro: n >= 3 ? 0.16 : 0,
    obstacles: n >= 3 ? Math.min(1 + Math.floor((n - 3) / 5), 5) : 0,
    cats: n >= 6 ? (n >= 15 ? 2 : 1) : 0,
  };
}

// Hand-made tutorial levels.
const HANDMADE = {
  1: {
    w: 4,
    h: 4,
    cars: [
      { type: 'car', dir: 1, x: 3, y: 1 },
      { type: 'car', dir: 0, x: 2, y: 2 },
      { type: 'car', dir: 3, x: 0, y: 3 },
      { type: 'car', dir: 0, x: 0, y: 0 },
      { type: 'car', dir: 1, x: 2, y: 0 },
    ],
    obstacles: [],
    cats: [],
  },
  2: {
    w: 4,
    h: 5,
    cars: [
      { type: 'car', dir: 0, x: 1, y: 1 },
      { type: 'car', dir: 1, x: 3, y: 3 },
      { type: 'car', dir: 2, x: 0, y: 4 },
      { type: 'car', dir: 3, x: 2, y: 0 },
      { type: 'car', dir: 0, x: 2, y: 1 },
      { type: 'car', dir: 2, x: 3, y: 2 },
    ],
    obstacles: [{ x: 1, y: 0, kind: 'tree' }],
    cats: [],
  },
};

function finalize(level) {
  for (const c of level.cars) c.len = LENGTHS[c.type];
  return level;
}

export function generateLevel(n) {
  if (HANDMADE[n]) {
    const lv = JSON.parse(JSON.stringify(HANDMADE[n]));
    return finalize(lv);
  }
  const p = levelParams(n);
  const R = rng(n * 9973 + 17);
  let best = null;
  for (let attempt = 0; attempt < p.attempts; attempt++) {
    const lv = tryGenerate(p, R);
    const s = scoreLevel(lv);
    if (!best || s > best.score) best = { ...lv, score: s };
  }
  if (p.refine) {
    const refined = refine(best, p, R);
    refined.score = scoreLevel(refined);
    return refined;
  }
  return best;
}

function randomType(p, R) {
  const r = R();
  return r < p.truck ? 'truck' : r < p.truck + p.micro ? 'micro' : 'car';
}

function fits(level, grid, car) {
  const { w, h } = level;
  return carCells(car).every(([x, y]) => x >= 0 && y >= 0 && x < w && y < h && grid[y * w + x] === -1);
}

function evaluate(level, target, p) {
  const r = solve(level);
  if (!r.solved) return null;
  const cells = level.cars.reduce((a, c) => a + c.len, 0) + level.obstacles.length;
  const depth = Math.min(r.layers, p.targetLayers) * 12 - Math.max(0, r.layers - p.targetLayers) * 8;
  const free = -Math.abs(r.firstFree - p.minFree) * 2.5;
  return depth + free - countOpenExits(level) * 0.4 - Math.max(0, target - cells) * 2 - level.cars.length * 0.3;
}

/**
 * Simulated-annealing pass: nudge vehicles around (relocate, rotate, add, remove) and keep
 * changes that lengthen the dependency chain while the lot stays solvable.
 */
function refine(level, p, R) {
  const target = Math.floor(level.w * level.h * p.density);
  let cur = { ...level, cars: level.cars.map((c) => ({ ...c })) };
  let curScore = evaluate(cur, target, p);
  let best = cur;
  let bestScore = curScore;
  for (let it = 0; it < p.refine; it++) {
    const T = 3 * (1 - it / p.refine) + 0.05;
    const cars = cur.cars.map((c) => ({ ...c }));
    const next = { ...cur, cars };
    const op = R();
    const i = Math.floor(R() * cars.length);
    if (op < 0.45 && cars.length) {
      // relocate a vehicle (sometimes as a different type)
      const removed = cars.splice(i, 1)[0];
      const grid = buildGrid(next);
      const type = R() < 0.7 ? removed.type : randomType(p, R);
      const car = { type, len: LENGTHS[type], dir: Math.floor(R() * 4), x: Math.floor(R() * cur.w), y: Math.floor(R() * cur.h) };
      if (!fits(next, grid, car)) continue;
      cars.push(car);
    } else if (op < 0.7 && cars.length) {
      // rotate in place around its head cell
      const c = cars[i];
      const old = c.dir;
      c.dir = (c.dir + 1 + Math.floor(R() * 3)) % 4;
      const others = { ...next, cars: cars.filter((_, k) => k !== i) };
      if (!fits(next, buildGrid(others), c)) {
        c.dir = old;
        continue;
      }
    } else if (op < 0.9) {
      // add a vehicle into empty space
      const grid = buildGrid(next);
      const type = randomType(p, R);
      const car = { type, len: LENGTHS[type], dir: Math.floor(R() * 4), x: Math.floor(R() * cur.w), y: Math.floor(R() * cur.h) };
      if (!fits(next, grid, car)) continue;
      cars.push(car);
    } else if (cars.length > 3) {
      cars.splice(i, 1);
    }
    const sc = evaluate(next, target, p);
    if (sc === null) continue;
    if (sc >= curScore || R() < Math.exp((sc - curScore) / T)) {
      cur = next;
      curScore = sc;
      if (sc > bestScore) {
        best = next;
        bestScore = sc;
      }
    }
  }
  // Cats go on empty cells of the final layout.
  const grid = buildGrid(best);
  const empty = [];
  for (let k = 0; k < best.w * best.h; k++) if (grid[k] === -1) empty.push(k);
  const cats = [];
  for (let k = 0; k < p.cats && empty.length > 2; k++) {
    const cell = empty.splice(Math.floor(R() * empty.length), 1)[0];
    cats.push({ x: cell % best.w, y: Math.floor(cell / best.w) });
  }
  return { w: best.w, h: best.h, cars: best.cars, obstacles: best.obstacles, cats };
}

function openRouteCells(level, grid) {
  const { w, h, cars } = level;
  const out = [];
  cars.forEach((c, i) => {
    const blocked = (x, y) => grid[y * w + x] !== -1 && grid[y * w + x] !== i;
    for (const sign of canReverse(c) ? [1, -1] : [1]) {
      const res = scanPath(w, h, c, sign, blocked);
      if (!res.clear) continue;
      const [dx, dy] = DIRS[res.dir];
      let [sx, sy] = sign > 0 ? [c.x, c.y] : carCells(c)[c.len - 1];
      for (let k = 1; k <= res.dist; k++) out.push([sx + dx * k, sy + dy * k]);
    }
  });
  return out;
}

/** Total number of open escape directions across all vehicles (lower = more locked in). */
function countOpenExits(level) {
  const { w, h, cars } = level;
  const grid = buildGrid(level);
  let open = 0;
  cars.forEach((c, i) => {
    const blocked = (x, y) => grid[y * w + x] !== -1 && grid[y * w + x] !== i;
    if (scanPath(w, h, c, 1, blocked).clear) open++;
    if (canReverse(c) && scanPath(w, h, c, -1, blocked).clear) open++;
  });
  return open;
}

function tryGenerate(p, R) {
  const { w, h } = p;
  const grid = new Int16Array(w * h).fill(-1);
  const obstacles = [];
  const cars = [];
  for (let i = 0; i < p.obstacles * 3 && obstacles.length < p.obstacles; i++) {
    const x = Math.floor(R() * w);
    const y = Math.floor(R() * h);
    if (grid[y * w + x] !== -1) continue;
    grid[y * w + x] = -2;
    obstacles.push({ x, y, kind: R() < 0.55 ? 'tree' : 'cone' });
  }
  const target = Math.floor(w * h * p.density);
  let filled = obstacles.length;
  const blocked = (cx, cy) => grid[cy * w + cx] !== -1;
  const level = { w, h, cars, obstacles, cats: [] };
  for (let stall = 0; filled < target && stall < 6; ) {
    // Collect a handful of legal placements...
    const cands = [];
    // Cells on the open escape routes of vehicles that could leave right now. Parking on
    // them is what creates "this car must go before that one" dependencies.
    const routes = p.pressure > 1 ? openRouteCells(level, grid) : [];
    for (let tries = 0; tries < 300 && cands.length < p.pressure; tries++) {
      const r = R();
      const type = r < p.truck ? 'truck' : r < p.truck + p.micro ? 'micro' : 'car';
      const len = LENGTHS[type];
      const dir = Math.floor(R() * 4);
      let x = Math.floor(R() * w);
      let y = Math.floor(R() * h);
      if (routes.length && R() < 0.6) {
        const [cx, cy] = routes[Math.floor(R() * routes.length)];
        const k = Math.floor(R() * len);
        x = cx + DIRS[dir][0] * k;
        y = cy + DIRS[dir][1] * k;
      }
      const car = { type, len, dir, x, y };
      const cells = carCells(car);
      if (cells.some(([cx, cy]) => cx < 0 || cy < 0 || cx >= w || cy >= h || grid[cy * w + cx] !== -1)) continue;
      // Reverse-construction guarantee: every new vehicle must have an exit given the
      // vehicles already placed. Removing them in reverse order always solves the lot.
      const fw = scanPath(w, h, car, 1, blocked).clear;
      const bw = canReverse(car) && scanPath(w, h, car, -1, blocked).clear;
      if (!fw && !bw) continue;
      cands.push(car);
    }
    if (!cands.length) {
      stall++;
      continue;
    }
    // ...and keep the one that deepens the puzzle most: longest chain of dependencies
    // first, then the fewest vehicles that can simply drive away right now.
    let best = cands[0];
    if (cands.length > 1) {
      let bestScore = -Infinity;
      for (const c of cands) {
        cars.push(c);
        const a = solve(level);
        const open = countOpenExits(level);
        cars.pop();
        const sc = a.layers * 100 - a.firstFree * 4 - open * 2 + c.len + R() * 3;
        if (sc > bestScore) {
          bestScore = sc;
          best = c;
        }
      }
    }
    const idx = cars.length;
    cars.push(best);
    for (const [cx, cy] of carCells(best)) grid[cy * w + cx] = idx;
    filled += best.len;
  }
  const cats = [];
  const empty = [];
  for (let i = 0; i < w * h; i++) if (grid[i] === -1) empty.push(i);
  for (let i = 0; i < p.cats && empty.length > 2; i++) {
    const k = Math.floor(R() * empty.length);
    const cell = empty.splice(k, 1)[0];
    cats.push({ x: cell % w, y: Math.floor(cell / w) });
  }
  return { w, h, cars, obstacles, cats };
}

/** Build an occupancy lookup for a level description (cats ignored: they can always be shooed). */
export function buildGrid(level, removed = new Set()) {
  const { w, h } = level;
  const grid = new Int16Array(w * h).fill(-1);
  for (const o of level.obstacles) grid[o.y * w + o.x] = -2;
  level.cars.forEach((c, i) => {
    if (removed.has(i)) return;
    for (const [x, y] of carCells(c)) grid[y * w + x] = i;
  });
  return grid;
}

/** Vehicles that can leave right now: [{ index, sign }]. */
export function freeMoves(level, removed = new Set()) {
  const { w, h } = level;
  const grid = buildGrid(level, removed);
  const moves = [];
  level.cars.forEach((c, i) => {
    if (removed.has(i)) return;
    const blocked = (x, y) => grid[y * w + x] !== -1 && grid[y * w + x] !== i;
    if (scanPath(w, h, c, 1, blocked).clear) moves.push({ index: i, sign: 1 });
    else if (canReverse(c) && scanPath(w, h, c, -1, blocked).clear) moves.push({ index: i, sign: -1 });
  });
  return moves;
}

/**
 * Greedy solve. Removing a vehicle never blocks another, so if any order works, greedy works.
 * Returns { solved, layers } where layers = number of "waves" needed.
 */
export function solve(level) {
  const removed = new Set();
  let layers = 0;
  let firstFree = 0;
  while (removed.size < level.cars.length) {
    const moves = freeMoves(level, removed);
    if (!moves.length) return { solved: false, layers, firstFree };
    if (layers === 0) firstFree = moves.length;
    for (const m of moves) removed.add(m.index);
    layers++;
  }
  return { solved: true, layers, firstFree };
}

/** Rough difficulty bucket from the dependency depth, used for the HUD label. */
export function difficultyLabel(layers) {
  if (layers <= 2) return 'Easy';
  if (layers <= 5) return 'Medium';
  if (layers <= 8) return 'Hard';
  if (layers <= 12) return 'Expert';
  return 'Brutal';
}

function scoreLevel(lv) {
  const { solved, layers } = solve(lv);
  if (!solved) return -1e9;
  const initial = freeMoves(lv);
  const blockedFrac = 1 - initial.length / Math.max(1, lv.cars.length);
  const reverseOnly = initial.filter((m) => m.sign < 0).length;
  const cells = lv.cars.reduce((a, c) => a + c.len, 0);
  return layers * 10 + blockedFrac * 12 + reverseOnly * 1.5 + cells * 0.2;
}
