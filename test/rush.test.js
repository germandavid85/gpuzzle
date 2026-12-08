import assert from 'node:assert/strict';
import {
  makeBoard,
  place,
  fits,
  dropDistance,
  rotatePose,
  spawnPose,
  fullRows,
  bodiesInRows,
  settle,
  bodyBelow,
  shiftUp,
  bodyCells,
  unplace,
} from '../src/rushLogic.js';

const car = (len, dir, x, y) => ({ kind: 'car', len, dir, x, y });

// Spawn poses keep the whole vehicle at or above row 0, pivot in the middle column.
{
  const b = makeBoard(7, 12);
  for (const len of [1, 2, 3]) {
    for (const dir of [0, 1, 2, 3]) {
      const p = spawnPose(b, len, dir);
      const cells = bodyCells({ kind: 'car', len, ...p });
      assert.ok(cells.every(([, y]) => y <= 0), `spawn len${len} dir${dir} above lot`);
      assert.ok(cells.some(([, y]) => y === 0), `spawn len${len} dir${dir} touches row 0`);
      assert.ok(cells.every(([x]) => x >= 0 && x < 7), 'spawn inside columns');
    }
  }
}

// A vertical truck drops all the way to the floor of an empty lot.
{
  const b = makeBoard(7, 12);
  const t = car(3, 2, 3, 0); // facing south, head at row 0
  assert.equal(dropDistance(b, t), 11);
}

// Rotation keeps the middle cell and kicks off walls.
{
  const b = makeBoard(7, 12);
  const t = car(3, 2, 3, 5); // cells (3,5) (3,4) (3,3), pivot (3,4)
  const p = rotatePose(b, t, 1); // -> facing west
  assert.deepEqual(p, { dir: 3, x: 2, y: 4 });
  const edge = car(3, 2, 0, 5); // in column 0, turning west would poke out at x=-1
  const k = rotatePose(b, edge, 1);
  assert.ok(k && fits(b, edge, k), 'kicked rotation fits');
}

// Full rows, bodies in rows, rigid settling with a bridge.
{
  const b = makeBoard(4, 4);
  const bodies = [car(2, 1, 1, 3), car(2, 1, 3, 3), car(1, 2, 0, 2), car(2, 1, 2, 1)];
  bodies.forEach((x) => place(b, x));
  assert.deepEqual(fullRows(b), [3]);
  const inRow = bodiesInRows(b, [3]);
  assert.equal(inRow.length, 2);
  for (const x of inRow) unplace(b, x);
  const rest = bodies.filter((x) => !inRow.includes(x));
  const moved = settle(b, rest);
  assert.equal(moved.length, 2);
  assert.equal(rest[0].y, 3, 'micro falls to the floor');
  assert.equal(rest[1].y, 3, 'horizontal car falls to the floor');
}

// The falling piece counts as solid while settling.
{
  const b = makeBoard(3, 4);
  const m = car(1, 2, 1, 0);
  place(b, m);
  settle(b, [m], (x, y) => x === 1 && y === 2);
  assert.equal(m.y, 1);
}

// Tow truck finds what it landed on; roadworks push everything up.
{
  const b = makeBoard(5, 6);
  const low = car(2, 1, 2, 5);
  place(b, low);
  const tow = car(2, 1, 2, 4);
  assert.equal(bodyBelow(b, tow), low);
  assert.ok(shiftUp(b, [low]));
  assert.equal(low.y, 4);
  const top = car(1, 2, 0, 0);
  place(b, top);
  assert.equal(shiftUp(b, [low, top]), false, 'overflow when something is on the top row');
}

console.log('OK — rush board rules');
