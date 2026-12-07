import assert from 'node:assert/strict';
import { generateLevel, solve, carCells, freeMoves } from '../src/levels.js';

let total = 0;
for (let n = 1; n <= 120; n++) {
  const lv = generateLevel(n);
  const seen = new Set();
  for (const o of lv.obstacles) seen.add(`${o.x},${o.y}`);
  for (const c of lv.cars) {
    for (const [x, y] of carCells(c)) {
      assert.ok(x >= 0 && y >= 0 && x < lv.w && y < lv.h, `level ${n}: vehicle out of bounds`);
      const k = `${x},${y}`;
      assert.ok(!seen.has(k), `level ${n}: overlap at ${k}`);
      seen.add(k);
    }
  }
  for (const cat of lv.cats) assert.ok(!seen.has(`${cat.x},${cat.y}`), `level ${n}: cat on occupied cell`);
  const res = solve(lv);
  assert.ok(res.solved, `level ${n} must be solvable`);
  assert.ok(freeMoves(lv).length > 0, `level ${n} needs an opening move`);
  // Determinism
  assert.deepEqual(generateLevel(n).cars, lv.cars, `level ${n} must be deterministic`);
  total += lv.cars.length;
  if (n <= 20 || n % 20 === 0) {
    console.log(`L${n}: ${lv.w}x${lv.h} vehicles=${lv.cars.length} trucks=${lv.cars.filter((c) => c.type === 'truck').length} cats=${lv.cats.length} layers=${res.layers}`);
  }
}
console.log(`OK — 120 levels valid, ${total} vehicles total`);
