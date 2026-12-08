// Rush Hour board rules (no three.js, unit-tested in Node).
//
// The lot is a w×h grid seen from above. Vehicles roll in from the top (row 0 side) and are
// pulled "down" (towards larger y, the bottom of the screen) like falling Tetris pieces until
// they rest on the floor or on something already parked. Every vehicle is a rigid body.
//
// Board: { w, h, grid } where grid[y * w + x] is the body occupying that cell, or null.
// Body:  { kind: 'car' | 'obs', len, dir, x, y }   (for cars (x, y) is the head cell)

import { DIRS, carCells } from './levels.js';

export const RUSH_W = 7;
export const RUSH_H = 12;

export function makeBoard(w = RUSH_W, h = RUSH_H) {
  return { w, h, grid: new Array(w * h).fill(null) };
}

export function bodyCells(b) {
  return b.kind === 'obs' ? [[b.x, b.y]] : carCells(b);
}

function cellFree(board, x, y, self, blocked) {
  if (x < 0 || x >= board.w || y >= board.h) return false;
  if (y < 0) return true; // above the lot: the entrance lane is always open
  if (blocked && blocked(x, y)) return false;
  const o = board.grid[y * board.w + x];
  return !o || o === self;
}

/** Would `b` fit if it were moved to the given (dir, x, y)? */
export function fits(board, b, pose = b, blocked = null) {
  const probe = { kind: b.kind, len: b.len, dir: pose.dir, x: pose.x, y: pose.y };
  return bodyCells(probe).every(([x, y]) => cellFree(board, x, y, b, blocked));
}

export function place(board, b) {
  for (const [x, y] of bodyCells(b)) if (y >= 0) board.grid[y * board.w + x] = b;
}

export function unplace(board, b) {
  for (const [x, y] of bodyCells(b)) {
    if (y < 0) continue;
    const i = y * board.w + x;
    if (board.grid[i] === b) board.grid[i] = null;
  }
}

export function canShift(board, b, dx, dy, blocked = null) {
  return fits(board, b, { dir: b.dir, x: b.x + dx, y: b.y + dy }, blocked);
}

/** How many rows a (not yet placed) piece can fall. */
export function dropDistance(board, piece, blocked = null) {
  let k = 0;
  while (canShift(board, piece, 0, k + 1, blocked)) k++;
  return k;
}

/**
 * Turn a piece by ±90° around its middle cell, trying a few nudges ("wall kicks") when
 * the turned piece would overlap something. Returns the new pose or null.
 */
export function rotatePose(board, piece, delta = 1, blocked = null) {
  const dir = (piece.dir + delta + 4) % 4;
  const pi = Math.floor((piece.len - 1) / 2);
  const [fx, fy] = DIRS[piece.dir];
  const px = piece.x - fx * pi;
  const py = piece.y - fy * pi;
  const [nx, ny] = DIRS[dir];
  const hx = px + nx * pi;
  const hy = py + ny * pi;
  const kicks = [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0], [-1, -1], [1, -1], [0, -2]];
  for (const [kx, ky] of kicks) {
    const pose = { dir, x: hx + kx, y: hy + ky };
    if (fits(board, piece, pose, blocked)) return pose;
  }
  return null;
}

/** Spawn pose: pivot cell at the top middle of the lot. */
export function spawnPose(board, len, dir) {
  const pi = Math.floor((len - 1) / 2);
  const [nx, ny] = DIRS[dir];
  const px = Math.floor(board.w / 2);
  // Keep the whole vehicle at or above row 0 so it rolls in from the entrance.
  const cells = [];
  for (let i = 0; i < len; i++) cells.push(-ny * (i - pi));
  const lowest = Math.max(...cells);
  const py = -lowest;
  return { dir, x: px + nx * pi, y: py + ny * pi };
}

export function fullRows(board) {
  const rows = [];
  for (let y = 0; y < board.h; y++) {
    let full = true;
    for (let x = 0; x < board.w; x++) {
      if (!board.grid[y * board.w + x]) {
        full = false;
        break;
      }
    }
    if (full) rows.push(y);
  }
  return rows;
}

/** Bodies that touch any of the given rows. */
export function bodiesInRows(board, rows) {
  const set = new Set();
  for (const y of rows) for (let x = 0; x < board.w; x++) set.add(board.grid[y * board.w + x]);
  set.delete(null);
  return [...set];
}

const lowestRow = (b) => Math.max(...bodyCells(b).map(([, y]) => y));

/**
 * Rigid-body gravity: every body falls until it rests on the floor or another body.
 * Returns the bodies that moved. `blocked(x, y)` marks extra solid cells (the falling piece).
 */
export function settle(board, bodies, blocked = null) {
  const moved = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    const order = bodies.slice().sort((a, b) => lowestRow(b) - lowestRow(a));
    for (const b of order) {
      if (!canShift(board, b, 0, 1, blocked)) continue;
      unplace(board, b);
      while (canShift(board, b, 0, 1, blocked)) b.y += 1;
      place(board, b);
      moved.add(b);
      changed = true;
    }
  }
  return [...moved];
}

/** The body directly underneath a resting piece (what a tow truck hooks onto). */
export function bodyBelow(board, piece) {
  for (const [x, y] of bodyCells(piece)) {
    const by = y + 1;
    if (by < 0 || by >= board.h) continue;
    const o = board.grid[by * board.w + x];
    if (o && o !== piece) return o;
  }
  return null;
}

/** Push every body up one row (roadworks). Returns false if something would leave the lot. */
export function shiftUp(board, bodies) {
  if (bodies.some((b) => bodyCells(b).some(([, y]) => y <= 0))) return false;
  for (const b of bodies) unplace(board, b);
  for (const b of bodies) {
    b.y -= 1;
    place(board, b);
  }
  return true;
}

export function lineScore(rows, level) {
  const table = [0, 100, 300, 500, 800, 1200, 1600];
  return table[Math.min(rows, table.length - 1)] * level;
}

export function fallInterval(level) {
  return Math.max(0.07, 0.9 * Math.pow(0.84, level - 1));
}
