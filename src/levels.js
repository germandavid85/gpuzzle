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
  const w = Math.min(4 + Math.floor((n - 1) / 4), 8);
  const h = Math.min(w + (n > 1 ? 1 : 0) + (n >= 12 ? 1 : 0), 10);
  return {
    w,
    h,
    density: Math.min(0.55 + n * 0.022, 0.88),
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
  for (let attempt = 0; attempt < 16; attempt++) {
    const lv = tryGenerate(p, R);
    const s = scoreLevel(lv);
    if (!best || s > best.score) best = { ...lv, score: s };
  }
  return best;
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
  for (let tries = 0; filled < target && tries < 1500; tries++) {
    const r = R();
    const type = r < p.truck ? 'truck' : r < p.truck + p.micro ? 'micro' : 'car';
    const len = LENGTHS[type];
    const car = { type, len, dir: Math.floor(R() * 4), x: Math.floor(R() * w), y: Math.floor(R() * h) };
    const cells = carCells(car);
    if (cells.some(([cx, cy]) => cx < 0 || cy < 0 || cx >= w || cy >= h || grid[cy * w + cx] !== -1)) continue;
    // Reverse-construction guarantee: every new vehicle must have an exit given the
    // vehicles already placed. Removing them in reverse order always solves the lot.
    const fw = scanPath(w, h, car, 1, blocked).clear;
    const bw = canReverse(car) && scanPath(w, h, car, -1, blocked).clear;
    if (!fw && !bw) continue;
    const idx = cars.length;
    cars.push(car);
    for (const [cx, cy] of cells) grid[cy * w + cx] = idx;
    filled += len;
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
  while (removed.size < level.cars.length) {
    const moves = freeMoves(level, removed);
    if (!moves.length) return { solved: false, layers };
    for (const m of moves) removed.add(m.index);
    layers++;
  }
  return { solved: true, layers };
}

function scoreLevel(lv) {
  const { solved, layers } = solve(lv);
  if (!solved) return -1e9;
  const initial = freeMoves(lv);
  const blockedFrac = 1 - initial.length / Math.max(1, lv.cars.length);
  const reverseOnly = initial.filter((m) => m.sign < 0).length;
  const cells = lv.cars.reduce((a, c) => a + c.len, 0);
  return layers * 4 + blockedFrac * 10 + reverseOnly * 1.5 + cells * 0.3;
}
