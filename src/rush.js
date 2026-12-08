// Rush Hour: the parking lot meets falling-block puzzles.
// Vehicles roll in from the entrance and fall towards the bottom of the lot. Fill a whole row
// and every vehicle touching it gets towed away; everything above settles down (and may chain).
// Parked vehicles can still be driven out, but each attempt costs an exit ticket 🎟️, earned
// by clearing rows. Roadworks push the lot up from below, and the lot overflowing ends the run.
import * as THREE from 'three';
import { DIRS, LENGTHS, canReverse, scanPath, rng } from './levels.js';
import { THEMES, CAR_COLORS, buildVehicle, buildObstacle, buildEnvironment } from './models.js';
import {
  RUSH_W,
  RUSH_H,
  makeBoard,
  place,
  unplace,
  fits,
  canShift,
  dropDistance,
  rotatePose,
  spawnPose,
  fullRows,
  bodiesInRows,
  settle,
  bodyBelow,
  shiftUp,
  bodyCells,
  lineScore,
  fallInterval,
} from './rushLogic.js';
import { sfx } from './audio.js';

const V3 = THREE.Vector3;
const $ = (id) => document.getElementById(id);
const headingFor = (dx, dz) => Math.atan2(-dz, dx);
function lerpAngle(a, b, t) {
  const d = ((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
}

const LOCK_DELAY = 0.5;
const MAX_LOCK_RESETS = 15;
const START_TICKETS = 3;
const MAX_TICKETS = 9;
const LINES_PER_LEVEL = 6;
const TOW_EVERY = 13;
const CLEAR_TIME = 0.42;
const ROW_NAMES = ['', '', 'Double!', 'Triple!', 'Quad!', 'Mega!', 'Ultra!'];

export class RushMode {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.over = false;
  }

  /* ------------------------------------------------------------------ */
  /* Lifecycle                                                           */
  /* ------------------------------------------------------------------ */
  start() {
    const g = this.g;
    g.clearLevel();
    g.mode = 'rush';
    this.board = makeBoard(RUSH_W, RUSH_H);
    g.level = { w: RUSH_W, h: RUSH_H, cars: [], obstacles: [], cats: [] };
    g.grid = this.board.grid;
    g.hearts = 3;
    g.finished = false;
    g.exitsThisLevel = 0;
    g.setCraneMode(false);

    this.R = rng((Date.now() ^ 0x5bd1e995) >>> 0);
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.tickets = START_TICKETS;
    this.chain = 0;
    this.piece = null;
    this.pieceSet = new Set();
    this.queue = [];
    this.bag = [];
    this.pieceCount = 0;
    this.locks = 0;
    this.fallT = 0;
    this.lockT = 0;
    this.lockResets = 0;
    this.busy = 0;
    this.vanishing = [];
    this.cones = [];
    this.soft = false;
    this.over = false;
    this.themeIdx = -1;
    this.roadworksT = this.roadworksInterval();
    this.warned = false;
    this.active = true;
    document.body.classList.add('rush');

    this.applyTheme(true);

    const ghostMat = new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.45, depthWrite: false });
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 0.04, 0.86), ghostMat);
    this.ghost.visible = false;
    g.levelRoot.add(this.ghost);

    for (let i = 0; i < 2; i++) this.queue.push(this.makeQueued(i));

    g.tipKey = 'rush';
    g.updateHud();
    g.resize();
    g.refreshTip();
  }

  stop() {
    this.active = false;
    this.soft = false;
    document.body.classList.remove('rush');
  }

  applyTheme(initial = false) {
    const g = this.g;
    const idx = (this.level - 1) % THEMES.length;
    if (idx === this.themeIdx) return;
    this.themeIdx = idx;
    const theme = THEMES[idx];
    if (g.env) {
      g.levelRoot.remove(g.env.group);
      g.disposeTree(g.env.group);
    }
    if (g.weather) {
      g.levelRoot.remove(g.weather.pts);
      g.disposeTree(g.weather.pts);
      g.weather = null;
    }
    const env = buildEnvironment(RUSH_W, RUSH_H, theme, rng(idx * 17 + 3), { entry: true });
    env.shadowExt = Math.max(env.ox, env.oz) + 8;
    this.oz = env.oz;
    env.extraPts = [new V3(-1, 0, this.slotZ(1) - 1.6), new V3(1, 0, this.slotZ(1) - 1.6)];
    g.env = env;
    g.levelRoot.add(env.group);
    g.applyTheme(theme, env);
    g.setupWeather(theme, env);
    if (!initial) g.fitCamera();
  }

  slotZ(k) {
    return -(this.oz + 1.9 + k * 3.2);
  }

  /* ------------------------------------------------------------------ */
  /* Vehicles                                                            */
  /* ------------------------------------------------------------------ */
  nextType() {
    if (this.pieceCount % TOW_EVERY === TOW_EVERY - 1) return 'tow';
    if (!this.bag.length) {
      this.bag = ['micro', 'micro', 'car', 'car', 'car', 'car', 'truck', 'truck'];
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.R() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
    }
    return this.bag.pop();
  }

  makeQueued(slot) {
    const g = this.g;
    const kind = this.nextType();
    const tow = kind === 'tow';
    const type = tow ? 'car' : kind;
    let color = CAR_COLORS[Math.floor(this.R() * CAR_COLORS.length)];
    let accessory = null;
    const roll = this.R();
    if (tow) {
      accessory = 'tow';
      color = 0xff8c42;
    } else if (type === 'car') {
      if (roll < 0.08) {
        accessory = 'taxi';
        color = 0xffc93c;
      } else if (g.theme.water && roll < 0.3) accessory = 'surf';
      else if (roll < 0.2) accessory = 'stripe';
    } else if (type === 'truck' && roll < 0.35) accessory = 'tanker';
    const grp = buildVehicle(type, color, { night: g.theme.night, accessory });
    grp.rotation.order = 'YXZ';
    const car = {
      kind: 'car',
      id: this.pieceCount++,
      type,
      len: LENGTHS[type],
      dir: 2,
      x: 0,
      y: 0,
      group: grp,
      state: 'queued',
      shake: 0,
      heading: headingFor(0, 1),
      intro: 1,
      mover: null,
      special: tow ? 'tow' : null,
      target: new V3(0, 0, this.slotZ(slot)),
    };
    grp.userData.ref = car;
    grp.position.set(0, 0, this.slotZ(slot + 1.5));
    grp.rotation.y = car.heading;
    g.levelRoot.add(grp);
    g.cars.push(car);
    return car;
  }

  spawn() {
    const g = this.g;
    g.cars = g.cars.filter((c) => c.state !== 'gone');
    const car = this.queue.shift();
    const dir = [1, 2, 3][Math.floor(this.R() * 3)];
    const pose = spawnPose(this.board, car.len, dir);
    Object.assign(car, pose);
    car.state = 'falling';
    this.piece = car;
    this.chain = 0;
    this.fallT = 0;
    this.lockT = 0;
    this.lockResets = 0;
    this.queue.forEach((c, i) => c.target.set(0, 0, this.slotZ(i)));
    this.queue.push(this.makeQueued(this.queue.length));
    this.onPieceMoved(false);
    if (!fits(this.board, car)) this.gameOver();
    else if (car.special === 'tow') g.toast('🪝 Tow truck! Drop it on a car to haul it away');
  }

  onPieceMoved(resetLock = true) {
    const p = this.piece;
    this.pieceSet = new Set(p ? bodyCells(p).map(([x, y]) => x * 1000 + y) : []);
    if (resetLock && this.lockT > 0 && this.lockResets < MAX_LOCK_RESETS) {
      this.lockT = 0;
      this.lockResets++;
    }
    this.updateGhost();
  }

  pieceBlocked = (x, y) => this.pieceSet.has(x * 1000 + y);

  updateGhost() {
    const p = this.piece;
    if (!p || this.over) {
      this.ghost.visible = false;
      return;
    }
    const d = dropDistance(this.board, p);
    const ghostCar = { ...p, y: p.y + d };
    const pos = this.g.carCenter(ghostCar);
    this.ghost.visible = d > 0;
    this.ghost.position.set(pos.x, 0.03, pos.z);
    this.ghost.scale.set(p.len - 0.12, 1, 1);
    this.ghost.rotation.y = headingFor(...DIRS[p.dir]);
  }

  /* ------------------------------------------------------------------ */
  /* Controls                                                            */
  /* ------------------------------------------------------------------ */
  canControl() {
    return this.active && this.piece && !this.over && this.busy <= 0 && $('overlay').classList.contains('hidden');
  }

  move(dx) {
    if (!this.canControl()) return false;
    if (!canShift(this.board, this.piece, dx, 0)) {
      this.piece.shake = 0.15;
      return false;
    }
    this.piece.x += dx;
    this.onPieceMoved(true);
    sfx.move();
    return true;
  }

  rotate(delta = 1) {
    if (!this.canControl()) return;
    const pose = rotatePose(this.board, this.piece, delta);
    if (!pose) {
      this.piece.shake = 0.2;
      sfx.refuse();
      return;
    }
    Object.assign(this.piece, pose);
    this.onPieceMoved(true);
    sfx.turn();
  }

  hardDrop() {
    if (!this.canControl()) return;
    const d = dropDistance(this.board, this.piece);
    this.piece.y += d;
    this.score += d * 2;
    this.onPieceMoved(false);
    this.lock(true);
  }

  setSoft(on) {
    this.soft = on;
  }

  cellPx() {
    const cam = this.g.camera;
    const a = new V3(0, 0, 0).project(cam);
    const b = new V3(1, 0, 0).project(cam);
    return Math.max(8, (Math.abs(b.x - a.x) / 2) * window.innerWidth);
  }

  dragMove(d, x) {
    const step = this.cellPx() * 0.85;
    let dx = x - d.lastX;
    while (Math.abs(dx) >= step) {
      const s = Math.sign(dx);
      this.move(s);
      d.lastX += s * step;
      dx -= s * step;
      d.moved = true;
    }
  }

  dragEnd(d, x, y) {
    const dx = x - d.x;
    const dy = y - d.y;
    const dt = performance.now() - d.t;
    if (!d.moved && Math.hypot(dx, dy) < 14) this.rotate(1);
    else if (dy > 60 && dy > Math.abs(dx) * 1.4 && dt < 500) this.hardDrop();
  }

  /** Tap / swipe on a parked vehicle: try to drive it out (costs a ticket). */
  tryMove(car, sign) {
    const g = this.g;
    if (this.over || this.busy > 0 || car.state !== 'parked') return;
    if (sign < 0 && !canReverse(car)) {
      car.shake = 0.35;
      sfx.refuse();
      g.toast('🚚 Trucks can’t reverse!');
      return;
    }
    const { w, h } = this.board;
    const res = scanPath(w, h, car, sign, (x, y) => {
      if (this.pieceBlocked(x, y)) return true;
      const o = this.board.grid[y * w + x];
      return !!o && o !== car;
    });
    if (res.clear && res.dir === 0) {
      car.shake = 0.35;
      sfx.refuse();
      g.toast('⛔ One way — that’s the entrance!');
      return;
    }
    if (this.tickets <= 0) {
      car.shake = 0.35;
      sfx.refuse();
      g.toast('🎟️ No exit tickets — clear a row to earn one');
      return;
    }
    this.tickets--;
    if (res.clear) {
      const pts = 15 * this.level;
      this.score += pts;
      g.popup(car.group.position.clone().setY(0.8), `🎟️ +${pts}`, '#1f9e6e');
      g.exitCar(car, sign);
    } else {
      g.bumpCar(car, res);
    }
    g.updateHud();
  }

  onBump(contact) {
    this.g.popup(contact.clone().setY(1.2), '🎟️ wasted', '#ff4d4d');
  }

  /* ------------------------------------------------------------------ */
  /* Simulation                                                          */
  /* ------------------------------------------------------------------ */
  bodies() {
    const cars = this.g.cars.filter((c) => c.state === 'parked');
    return cars.concat(this.cones.filter((c) => !c.vanishing));
  }

  update(dt) {
    if (!this.active) return;
    this.animate(dt);
    if (this.over || !$('overlay').classList.contains('hidden')) return;

    if (this.busy > 0) {
      this.busy -= dt;
      if (this.busy <= 0) this.finishClear();
      return;
    }

    if (settle(this.board, this.bodies(), this.pieceBlocked).length) {
      sfx.land();
      this.updateGhost();
    }
    const rows = fullRows(this.board);
    if (rows.length) {
      this.startClear(rows);
      return;
    }
    if (!this.piece) {
      this.spawn();
      return;
    }

    if (this.level >= 3) {
      this.roadworksT -= dt;
      if (!this.warned && this.roadworksT < 3) {
        this.warned = true;
        this.g.toast('🚧 Roadworks incoming — the lot is about to shrink!');
        sfx.warn();
      }
      if (this.roadworksT <= 0) this.roadworks();
    }

    const p = this.piece;
    if (!p) return;
    const interval = this.soft ? Math.min(0.035, fallInterval(this.level)) : fallInterval(this.level);
    if (canShift(this.board, p, 0, 1)) {
      this.lockT = 0;
      this.fallT += dt;
      while (this.fallT >= interval) {
        this.fallT -= interval;
        if (!canShift(this.board, p, 0, 1)) break;
        p.y += 1;
        if (this.soft) this.score += 1;
        this.onPieceMoved(false);
      }
      if (this.soft) this.g.updateHud();
    } else {
      this.fallT = 0;
      this.lockT += dt * (this.soft ? 3 : 1);
      if (this.lockT >= LOCK_DELAY) this.lock(false);
    }
  }

  lock(hard) {
    const g = this.g;
    const p = this.piece;
    this.piece = null;
    this.onPieceMoved(false);
    if (bodyCells(p).some(([, y]) => y < 0)) {
      p.state = 'parked';
      this.gameOver();
      return;
    }
    place(this.board, p);
    p.state = 'parked';
    g.pickables.push(p.group);
    this.score += 5;
    this.locks++;
    if (this.locks === 4) g.hideTip();
    if (hard) {
      g.shakeT = Math.max(g.shakeT, 0.12);
      sfx.slam();
    } else sfx.land();
    if (p.special === 'tow') {
      const target = bodyBelow(this.board, p);
      if (target) {
        const pts = 100 * this.level;
        this.score += pts;
        g.popup(p.group.position.clone().setY(1), `🪝 Towed! +${pts}`, '#e8612c');
        sfx.crane();
        this.vanish(p);
        this.vanish(target);
        this.busy = CLEAR_TIME;
      }
    }
    g.updateHud();
  }

  vanish(b) {
    b.vanishing = true;
    b.vanishT = 0;
    if (b.kind === 'car') {
      b.state = 'clearing';
      this.g.pickables = this.g.pickables.filter((x) => x !== b.group);
    }
    this.vanishing.push(b);
  }

  startClear(rows) {
    const g = this.g;
    const victims = bodiesInRows(this.board, rows);
    this.chain++;
    const vehicles = victims.filter((v) => v.kind === 'car').length;
    const pts = (lineScore(rows.length, this.level) + vehicles * 10) * this.chain;
    this.score += pts;
    this.lines += rows.length;
    const gained = Math.min(MAX_TICKETS, this.tickets + rows.length) - this.tickets;
    this.tickets += gained;
    victims.forEach((v) => this.vanish(v));
    this.busy = CLEAR_TIME;

    if (!this._flashGeo) this._flashGeo = new THREE.PlaneGeometry(1, 0.9);
    for (const y of rows) {
      const m = new THREE.Mesh(
        this._flashGeo,
        new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      m.rotation.x = -Math.PI / 2;
      m.scale.x = this.board.w + 0.4;
      const c = g.cellPos(0, y);
      m.position.set(0, 1.0, c.z);
      g.addParticle(m, { life: 0.5 });
    }
    const mid = g.cellPos(Math.floor(this.board.w / 2), rows[Math.floor(rows.length / 2)]).setY(1.2);
    const label = [ROW_NAMES[Math.min(rows.length, ROW_NAMES.length - 1)], this.chain > 1 ? `Chain ×${this.chain}` : ''].filter(Boolean).join(' ');
    g.popup(mid, `+${pts}${label ? ' ' + label : ''}`, '#b8860b');
    if (gained) g.after(0.25, () => g.popup(mid.clone().add(new V3(0, 0, 1)), `+${gained} 🎟️`, '#1f9e6e'));
    sfx.clear(rows.length + this.chain - 1);
    if (navigator.vibrate) navigator.vibrate(rows.length > 1 ? [30, 40, 30] : 30);

    const newLevel = 1 + Math.floor(this.lines / LINES_PER_LEVEL);
    if (newLevel > this.level) {
      this.level = newLevel;
      g.after(0.5, () => {
        g.toast(`⚡ Level ${this.level} — traffic speeds up!`);
        sfx.levelUp();
        this.applyTheme();
      });
    }
    g.updateHud();
  }

  finishClear() {
    const g = this.g;
    for (const b of this.vanishing) {
      unplace(this.board, b);
      g.levelRoot.remove(b.group);
      g.sparks(b.group.position.clone().setY(0.5));
      if (b.kind === 'car') b.state = 'gone';
      else {
        this.cones = this.cones.filter((c) => c !== b);
        g.obstacles = g.obstacles.filter((o) => o !== b);
      }
    }
    this.vanishing = [];
    g.cars = g.cars.filter((c) => c.state !== 'gone');
    this.busy = 0;
  }

  roadworksInterval() {
    return Math.max(12, 32 - this.level * 2);
  }

  roadworks() {
    const g = this.g;
    if (g.cars.some((c) => c.state === 'bumping')) {
      this.roadworksT = 0.5;
      return;
    }
    this.roadworksT = this.roadworksInterval();
    this.warned = false;
    if (!shiftUp(this.board, this.bodies())) {
      this.gameOver();
      return;
    }
    if (this.piece) {
      for (let k = 0; k < 4 && !fits(this.board, this.piece); k++) this.piece.y -= 1;
      this.onPieceMoved(false);
    }
    const gap = Math.floor(this.R() * this.board.w);
    const y = this.board.h - 1;
    for (let x = 0; x < this.board.w; x++) {
      if (x === gap) continue;
      const group = buildObstacle('cone', g.theme, this.R);
      const cone = { kind: 'obs', x, y, len: 1, dir: 0, group, wobble: 0.4, intro: 0 };
      group.userData.ref = cone;
      group.position.copy(g.cellPos(x, y));
      group.scale.setScalar(0.001);
      g.levelRoot.add(group);
      g.obstacles.push(cone);
      this.cones.push(cone);
      place(this.board, cone);
    }
    g.shakeT = 0.3;
    sfx.bump();
    this.updateGhost();
  }

  gameOver() {
    const g = this.g;
    if (this.over) return;
    this.over = true;
    this.soft = false;
    this.ghost.visible = false;
    sfx.fail();
    g.shakeT = 0.45;
    for (const c of g.cars) if (c.state === 'parked' || c.state === 'falling') c.shake = 0.6;
    const s = g.save;
    const isBest = this.score > (s.rushBest || 0);
    if (isBest) {
      s.rushBest = this.score;
      s.rushBestLines = this.lines;
    }
    g.persist();
    g.after(1.1, () => this.showGameOver(isBest));
  }

  showGameOver(isBest) {
    const g = this.g;
    const s = g.save;
    g.openOverlay(`
      <h2>Lot overflow! 🚧</h2>
      <div class="big-score">${this.score.toLocaleString()}</div>
      <p>${this.lines} rows towed · reached level ${this.level}</p>
      ${isBest ? '<p class="reward">🏆 New best score!</p>' : `<p>Best: ${(s.rushBest || 0).toLocaleString()}</p>`}
      <button class="big-btn" id="r-again">↻ Play again</button>
      <button class="big-btn secondary" id="r-menu">☰ Menu</button>
    `);
    if (isBest) g.confetti();
    $('r-again').onclick = () => {
      sfx.tap();
      this.start();
      g.closeOverlay();
    };
    $('r-menu').onclick = () => {
      sfx.tap();
      g.showMenu();
    };
  }

  /* ------------------------------------------------------------------ */
  /* Visuals                                                             */
  /* ------------------------------------------------------------------ */
  animate(dt) {
    const g = this.g;
    for (const c of g.cars) {
      if (c.mover || c.state === 'exiting' || c.state === 'gone' || c.state === 'bumping' || c.state === 'clearing') continue;
      const target = c.state === 'queued' ? c.target : g.carCenter(c);
      const k = 1 - Math.exp(-(c.state === 'falling' ? 26 : 14) * dt);
      const y = c.group.position.y;
      c.group.position.lerp(target, k);
      c.group.position.y = y + (0 - y) * k;
      c.heading = lerpAngle(c.heading, headingFor(...DIRS[c.dir]), 1 - Math.exp(-18 * dt));
      c.group.rotation.y = c.heading;
    }
    for (const o of this.cones) {
      if (o.vanishing) continue;
      o.group.position.lerp(g.cellPos(o.x, o.y), 1 - Math.exp(-14 * dt));
    }
    for (const b of this.vanishing) {
      b.vanishT += dt;
      const p = Math.min(1, b.vanishT / CLEAR_TIME);
      const s = p < 0.3 ? 1 + p : 1.3 * (1 - (p - 0.3) / 0.7);
      b.group.scale.setScalar(Math.max(0.001, s));
      b.group.position.y = p * 1.4;
      b.group.rotation.x = Math.sin(p * 20) * 0.1;
    }
    if (this.ghost?.visible) this.ghost.material.opacity = 0.42 + Math.sin(g.time * 6) * 0.12;
  }

  hud() {
    const g = this.g;
    $('level-label').textContent = `Level ${this.level}`;
    $('theme-name').innerHTML = `<span class="diff diff-brutal">Rush Hour</span> · ${g.theme.name}`;
    $('hearts').textContent = `🎟️ ${this.tickets}`;
    $('coins').textContent = `▤ ${this.lines} rows`;
    $('cars-left').textContent = `⭐ ${this.score.toLocaleString()}`;
  }
}
