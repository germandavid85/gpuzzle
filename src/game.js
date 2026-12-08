import * as THREE from 'three';
import { generateLevel, DIRS, carCells, scanPath, canReverse, rng, solve, difficultyLabel } from './levels.js';
import {
  THEMES,
  CAR_COLORS,
  buildVehicle,
  buildCat,
  buildObstacle,
  buildEnvironment,
  buildHintArrow,
  buildCrane,
} from './models.js';
import { sfx } from './audio.js';
import { RushMode } from './rush.js';

const MAX_HEARTS = 3;
const HINT_COST = 5;
const CRANE_COST = 25;
const CONTINUE_COST = 20;
const SAVE_KEY = 'gridlock-getaway-v1';
const REPO_URL = 'https://github.com/germandavid85/gpuzzle';

const $ = (id) => document.getElementById(id);
const V3 = THREE.Vector3;

const TIPS = {
  tap: '👆 <b>Tap a car</b> to drive it forward and out of the lot.',
  reverse: 'Headlights mark the front. <b>Swipe backwards</b> on a car to reverse it out!',
  micro: '🛺 Little <b>microcars</b> fit in a single space.',
  truck: '🚚 <b>Trucks can’t reverse</b> — look for the chevrons on the roof.',
  cat: '🐈 A stray cat! <b>Tap it</b> to shoo it somewhere else.',
  rush: 'Cars keep rolling in! <b>◀ ▶</b> steer · <b>⟳</b> turn · <b>⤓</b> park. <b>Fill a row</b> to tow it away. Tap a parked car to drive it out for 🎟️.',
};

const WIN_LINES = [
  'Smooth driving!',
  'Not a single scratch? Impressive.',
  'The attendant tips his hat.',
  'Traffic flows like poetry.',
  'Another lot liberated!',
  'Valet of the month material.',
];

function loadSave() {
  const fresh = { unlocked: 1, current: 1, coins: 60, stars: {}, seen: {}, sound: true };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && s.unlocked) return { ...fresh, ...s };
  } catch {
    /* ignore */
  }
  return fresh;
}

function lerpAngle(a, b, t) {
  const d = ((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
}
const headingFor = (dx, dz) => Math.atan2(-dz, dx);
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const easeOutBack = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function easeOutBounce(x) {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
}

/** Replace sharp corners of a polyline by quadratic curves. */
function smoothPath(pts, radius = 0.6) {
  const out = [pts[0].clone()];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const p = pts[i];
    const b = pts[i + 1];
    const r = Math.min(radius, p.distanceTo(a) / 2, p.distanceTo(b) / 2);
    if (r < 1e-3) {
      out.push(p.clone());
      continue;
    }
    const p0 = p.clone().add(a.clone().sub(p).normalize().multiplyScalar(r));
    const p2 = p.clone().add(b.clone().sub(p).normalize().multiplyScalar(r));
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const q = new V3()
        .addScaledVector(p0, (1 - t) * (1 - t))
        .addScaledVector(p, 2 * (1 - t) * t)
        .addScaledVector(p2, t * t);
      out.push(q);
    }
  }
  out.push(pts[pts.length - 1].clone());
  return out.filter((p, i) => i === 0 || p.distanceToSquared(out[i - 1]) > 1e-6);
}

export class Game {
  constructor(container) {
    this.save = loadSave();
    sfx.setEnabled(this.save.sound);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x666666, 1.2);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.levelRoot = new THREE.Group();
    this.fx = new THREE.Group();
    this.scene.add(this.levelRoot, this.fx);

    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.time = 0;
    this.particles = [];
    this.timers = [];
    this.cars = [];
    this.cats = [];
    this.obstacles = [];
    this.pickables = [];
    this.shakeT = 0;
    this.camBase = new V3();
    this.hintArrow = buildHintArrow();
    this.hintArrow.visible = false;
    this.scene.add(this.hintArrow);

    this.mode = 'classic';
    this.rush = new RushMode(this);

    this.bindInput();
    this.bindUI();
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());

    this.loadLevel(this.save.current);
    this.showMenu();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /* ------------------------------------------------------------------ */
  /* Persistence                                                         */
  /* ------------------------------------------------------------------ */
  persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch {
      /* private mode etc. */
    }
  }

  /* ------------------------------------------------------------------ */
  /* Level setup                                                         */
  /* ------------------------------------------------------------------ */
  /** Free GPU resources of everything under `root` except shared (cached) assets. */
  disposeTree(root) {
    const disposeGeos = new Set();
    const disposeMats = new Set();
    root.traverse((o) => {
      if (o.isMesh || o.isPoints) {
        if (o.geometry && !o.geometry.userData.cached) disposeGeos.add(o.geometry);
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) if (m && !m.userData.cached) disposeMats.add(m);
      }
    });
    disposeGeos.forEach((g) => g.dispose());
    disposeMats.forEach((m) => m.dispose());
  }

  clearLevel() {
    this.disposeTree(this.levelRoot);
    this.levelRoot.clear();
    this.env = null;
    for (const p of this.particles) this.removeParticle(p);
    this.particles = [];
    this.timers = [];
    this.cars = [];
    this.cats = [];
    this.obstacles = [];
    this.pickables = [];
    this.weather = null;
    this.clearHint();
  }

  cellPos(x, y) {
    return new V3(x - this.level.w / 2 + 0.5, 0, y - this.level.h / 2 + 0.5);
  }

  carCenter(car) {
    const cells = carCells(car);
    const a = this.cellPos(...cells[0]);
    const b = this.cellPos(...cells[cells.length - 1]);
    return a.add(b).multiplyScalar(0.5);
  }

  /** Sky, lights, fog and page colours for a theme; shadow frustum sized for `env`. */
  applyTheme(theme, env) {
    this.theme = theme;
    const sky = new THREE.Color(theme.sky);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 30, 80);
    this.hemi.color.set(theme.hemi[0]);
    this.hemi.groundColor.set(theme.hemi[1]);
    this.hemi.intensity = theme.hemi[2];
    this.sun.intensity = theme.sun;
    this.sun.color.set(theme.night ? 0x9fb0ff : 0xfff4e0);
    document.body.classList.toggle('night', !!theme.night);
    document.body.style.background = '#' + sky.getHexString();
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#' + sky.getHexString());
    const ext = env.shadowExt ?? Math.max(env.ox, env.oz) + 4;
    const sc = this.sun.shadow.camera;
    sc.left = -ext;
    sc.right = ext;
    sc.top = ext;
    sc.bottom = -ext;
    sc.near = 0.5;
    sc.far = 80;
    sc.updateProjectionMatrix();
    this.sun.position.set(-ext * 0.55, 22, ext * 0.35);
  }

  loadLevel(n) {
    if (this.rush.active) this.rush.stop();
    this.mode = 'classic';
    this.clearLevel();
    this.levelNum = n;
    const lv = generateLevel(n);
    this.level = lv;
    this.difficulty = difficultyLabel(solve(lv).layers);
    const theme = THEMES[Math.floor((n - 1) / 5) % THEMES.length];
    const R = rng(n * 31 + 7);
    const env = buildEnvironment(lv.w, lv.h, theme, R);
    this.env = env;
    this.levelRoot.add(env.group);
    this.applyTheme(theme, env);

    this.grid = new Array(lv.w * lv.h).fill(null);

    lv.obstacles.forEach((o, i) => {
      const m = buildObstacle(o.kind, theme, R);
      m.position.copy(this.cellPos(o.x, o.y));
      const ref = { kind: 'obs', group: m, wobble: 0, intro: -0.1 - i * 0.05 };
      m.userData.ref = ref;
      m.scale.setScalar(0.001);
      this.levelRoot.add(m);
      this.obstacles.push(ref);
      this.pickables.push(m);
      this.grid[o.y * lv.w + o.x] = ref;
    });

    lv.cars.forEach((c, i) => {
      let color = CAR_COLORS[Math.floor(R() * CAR_COLORS.length)];
      let accessory = null;
      const roll = R();
      if (c.type === 'car') {
        if (roll < 0.08) {
          accessory = 'taxi';
          color = 0xffc93c;
        } else if (theme.water && roll < 0.3) accessory = 'surf';
        else if (roll < 0.2) accessory = 'stripe';
      } else if (c.type === 'truck' && roll < 0.35) accessory = 'tanker';
      const g = buildVehicle(c.type, color, { night: theme.night, accessory });
      g.rotation.order = 'YXZ';
      const car = {
        kind: 'car',
        id: i,
        ...c,
        group: g,
        state: 'parked',
        shake: 0,
        heading: headingFor(...DIRS[c.dir]),
        intro: -0.15 - i * Math.min(0.035, 0.7 / lv.cars.length),
        mover: null,
      };
      g.userData.ref = car;
      g.position.copy(this.carCenter(car));
      g.rotation.y = car.heading;
      g.position.y = 4;
      this.levelRoot.add(g);
      this.cars.push(car);
      this.pickables.push(g);
      for (const [x, y] of carCells(car)) this.grid[y * lv.w + x] = car;
    });

    const catColors = [0xf29b38, 0x3b3b3b, 0xd9d4cc, 0x9a7b5f];
    lv.cats.forEach((ct, i) => {
      const g = buildCat(catColors[Math.floor(R() * catColors.length)]);
      const cat = { kind: 'cat', x: ct.x, y: ct.y, group: g, state: 'idle', phase: R() * 10, hop: null, jump: 0, intro: -0.6 - i * 0.1 };
      g.userData.ref = cat;
      g.position.copy(this.cellPos(ct.x, ct.y));
      g.rotation.y = R() * Math.PI * 2;
      g.scale.setScalar(0.001);
      this.levelRoot.add(g);
      this.cats.push(cat);
      this.pickables.push(g);
      this.grid[ct.y * lv.w + ct.x] = cat;
    });

    this.setupWeather(theme, env);

    this.hearts = MAX_HEARTS;
    this.craneMode = false;
    this.finished = false;
    this.exitsThisLevel = 0;
    this.updateHud();
    this.resize();
    this.pickTip();
  }

  setupWeather(theme, env) {
    if (!theme.snow && !theme.leaves && !theme.night) return;
    const count = theme.snow ? 700 : theme.leaves ? 140 : 160;
    const pos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sx = env.ox + 8;
    const sz = env.oz + 8;
    const palette = theme.snow ? [0xffffff] : theme.leaves ? theme.trees : [0x8fe9ff, 0xff7ad9, 0xfff1a8];
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * sx;
      pos[i * 3 + 1] = Math.random() * 10;
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * sz;
      col.set(palette[i % palette.length]);
      colors.set([col.r, col.g, col.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const m = new THREE.PointsMaterial({
      size: theme.snow ? 0.09 : theme.leaves ? 0.16 : 0.06,
      vertexColors: true,
      transparent: true,
      opacity: theme.night ? 0.8 : 0.95,
      depthWrite: false,
      blending: theme.night ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const pts = new THREE.Points(geo, m);
    this.levelRoot.add(pts);
    this.weather = { pts, sx, sz, speed: theme.snow ? 0.9 : theme.leaves ? 0.6 : -0.15, kind: theme.snow ? 'snow' : theme.leaves ? 'leaves' : 'fireflies' };
  }

  /* ------------------------------------------------------------------ */
  /* Camera                                                              */
  /* ------------------------------------------------------------------ */
  resize() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.renderer.setSize(W, H);
    this.fitCamera();
  }

  fitCamera() {
    if (!this.env) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cam = this.camera;
    cam.aspect = W / H;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();

    const hudVisible = !$('hud').classList.contains('hidden');
    let top = 112;
    let bottom = 100;
    if (hudVisible) {
      const t = $('cars-left').getBoundingClientRect();
      const b = document.querySelector(this.mode === 'rush' ? '#rush-controls' : '.hud-bottom').getBoundingClientRect();
      if (t.bottom > 0) top = t.bottom + 4;
      if (b.top > 0) bottom = H - b.top + 4;
    }
    const tilt = THREE.MathUtils.degToRad(W / H < 0.8 ? 62 : 56);
    const ex = this.env.ox + 0.3;
    const ez = this.env.oz + 0.3;
    const pts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, 0.9]) pts.push(new V3(sx * ex, y, sz * ez));
    pts.push(new V3(-1.6, 1.0, this.env.gateZ + 0.6));
    if (this.env.extraPts) pts.push(...this.env.extraPts);
    const availH = ((H - top - bottom) / H) * 2;
    const tmp = new V3();
    const measure = (d) => {
      cam.position.set(0, Math.sin(tilt) * d, Math.cos(tilt) * d);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      let minx = Infinity;
      let maxx = -Infinity;
      let miny = Infinity;
      let maxy = -Infinity;
      for (const p of pts) {
        tmp.copy(p).applyMatrix4(cam.matrixWorldInverse);
        if (tmp.z > -0.2) return { ok: false };
        tmp.copy(p).project(cam);
        minx = Math.min(minx, tmp.x);
        maxx = Math.max(maxx, tmp.x);
        miny = Math.min(miny, tmp.y);
        maxy = Math.max(maxy, tmp.y);
      }
      return { ok: maxx - minx <= 1.94 && maxy - miny <= availH * 0.98, minx, maxx, miny, maxy };
    };
    let lo = 3;
    let hi = 150;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (measure(mid).ok) hi = mid;
      else lo = mid;
    }
    const r = measure(hi);
    this.camBase.copy(cam.position);
    this.camDist = hi;
    const contentRow = ((1 - (r.miny + r.maxy) / 2) / 2) * H;
    const targetRow = top + (H - top - bottom) / 2;
    const contentCol = (((r.minx + r.maxx) / 2 + 1) / 2) * W;
    cam.setViewOffset(W, H, contentCol - W / 2, contentRow - targetRow, W, H);
    cam.updateProjectionMatrix();
    if (this.scene.fog) {
      this.scene.fog.near = hi * 1.3;
      this.scene.fog.far = hi * 3.2;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Input                                                               */
  /* ------------------------------------------------------------------ */
  bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => {
      sfx.unlock();
      if (this.inputBlocked()) return;
      const target = this.pick(e.clientX, e.clientY);
      if (this.mode === 'rush' && !(target?.kind === 'car' && target.state === 'parked')) {
        // Anywhere else on the board steers the falling car.
        this.down = { x: e.clientX, y: e.clientY, id: e.pointerId, rush: true, lastX: e.clientX, moved: false, t: performance.now() };
        return;
      }
      this.down = { x: e.clientX, y: e.clientY, id: e.pointerId, target };
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.down;
      if (d?.rush && d.id === e.pointerId && !this.inputBlocked()) this.rush.dragMove(d, e.clientX);
    });
    el.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d || d.id !== e.pointerId || this.inputBlocked()) return;
      if (d.rush) this.rush.dragEnd(d, e.clientX, e.clientY);
      else this.handleGesture(d, e.clientX, e.clientY);
    });
    el.addEventListener('pointercancel', () => (this.down = null));
    window.addEventListener('keydown', (e) => {
      if (this.mode === 'rush' && !this.inputBlocked()) {
        const k = e.key;
        const r = this.rush;
        if (k === 'ArrowLeft' || k === 'a') r.move(-1);
        else if (k === 'ArrowRight' || k === 'd') r.move(1);
        else if (k === 'ArrowUp' || k === 'w' || k === 'x') !e.repeat && r.rotate(1);
        else if (k === 'z' || k === 'q') !e.repeat && r.rotate(-1);
        else if (k === 'ArrowDown' || k === 's') r.setSoft(true);
        else if (k === ' ') !e.repeat && r.hardDrop();
        else if (k === 'p') this.showMenu();
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(k)) e.preventDefault();
      }
      if (this.mode === 'classic' && e.key === 'r' && !this.inputBlocked()) this.restart();
      if (this.mode === 'classic' && e.key === 'h' && !this.inputBlocked()) this.useHint();
      if (e.key === 'Escape') {
        if (this.craneMode) this.setCraneMode(false);
        else if ($('overlay').classList.contains('hidden')) this.showMenu();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowDown' || e.key === 's') this.rush.setSoft(false);
    });
    window.addEventListener('blur', () => this.rush.setSoft(false));
  }

  inputBlocked() {
    return !$('overlay').classList.contains('hidden') || this.finished;
  }

  pick(x, y) {
    const ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.ref) o = o.parent;
      if (!o) continue;
      const ref = o.userData.ref;
      if (ref.kind === 'car' && ref.state !== 'parked' && ref.state !== 'bumping') continue;
      return ref;
    }
    // Forgiving fallback: whatever occupies the cell under the pointer.
    const p = new V3();
    if (this.raycaster.ray.intersectPlane(new THREE.Plane(new V3(0, 1, 0), -0.3), p)) {
      const cx = Math.floor(p.x + this.level.w / 2);
      const cy = Math.floor(p.z + this.level.h / 2);
      if (cx >= 0 && cy >= 0 && cx < this.level.w && cy < this.level.h) return this.grid[cy * this.level.w + cx];
    }
    return null;
  }

  screenForward(car) {
    const c = car.group.position.clone();
    c.y = 0.3;
    const [fx, fz] = DIRS[car.dir];
    const a = c.clone().project(this.camera);
    const b = c.clone().add(new V3(fx, 0, fz)).project(this.camera);
    return { x: b.x - a.x, y: -(b.y - a.y) };
  }

  handleGesture(d, x, y) {
    const t = d.target;
    if (!t) return;
    const dx = x - d.x;
    const dy = y - d.y;
    const dist = Math.hypot(dx, dy);
    if (t.kind === 'cat') return this.shooCat(t);
    if (t.kind === 'obs') {
      t.wobble = 0.5;
      sfx.tap();
      return;
    }
    if (t.kind !== 'car' || t.state !== 'parked') return;
    if (this.craneMode) return this.liftCar(t);
    let sign = 1;
    if (dist > 14) {
      const f = this.screenForward(t);
      sign = dx * f.x + dy * f.y >= 0 ? 1 : -1;
    }
    this.tryMove(t, sign);
  }

  /* ------------------------------------------------------------------ */
  /* Core moves                                                          */
  /* ------------------------------------------------------------------ */
  freeCells(car) {
    for (const [x, y] of carCells(car)) {
      const i = y * this.level.w + x;
      if (this.grid[i] === car) this.grid[i] = null;
    }
    this.pickables = this.pickables.filter((g) => g !== car.group);
  }

  scan(car, sign, ignoreCats = false) {
    const { w, h } = this.level;
    return scanPath(w, h, car, sign, (x, y) => {
      const o = this.grid[y * w + x];
      if (!o || o === car) return false;
      if (ignoreCats && o.kind === 'cat') return false;
      return true;
    });
  }

  tryMove(car, sign) {
    if (this.mode === 'rush') return this.rush.tryMove(car, sign);
    if (car.state !== 'parked') return;
    if (sign < 0 && !canReverse(car)) {
      car.shake = 0.35;
      sfx.refuse();
      this.toast('🚚 Trucks can’t reverse!');
      return;
    }
    const res = this.scan(car, sign);
    if (res.clear) this.exitCar(car, sign);
    else this.bumpCar(car, res);
  }

  exitCar(car, sign) {
    this.freeCells(car);
    car.state = 'exiting';
    this.clearHint();
    this.hideTip();
    sfx.vroom(car.type === 'truck' ? 0.75 : car.type === 'micro' ? 1.35 : 1);
    this.exitsThisLevel++;

    const d = sign > 0 ? car.dir : (car.dir + 2) % 4;
    const [dx, dz] = DIRS[d];
    const c = car.group.position.clone();
    c.y = 0;
    const { A, B } = this.env;
    // Which way round the ring is shorter to reach the gate (bottom middle)?
    const edge = dx > 0 ? 1 : dx < 0 ? 3 : dz < 0 ? 0 : 2; // 0 top,1 right,2 bottom,3 left
    const p0 = dx !== 0 ? new V3(dx * A, 0, c.z) : new V3(c.x, 0, dz * B);
    const L = 4 * A + 4 * B;
    const param = [p0.x + A, 2 * A + (p0.z + B), 2 * A + 2 * B + (A - p0.x), 4 * A + 2 * B + (B - p0.z)][edge];
    const gateParam = 3 * A + 2 * B;
    const cw = (((gateParam - param) % L) + L) % L <= L / 2;
    const lane = cw ? -0.24 : 0.24; // drive on the right
    const A2 = A + lane;
    const B2 = B + lane;
    const corners = [new V3(-A2, 0, -B2), new V3(A2, 0, -B2), new V3(A2, 0, B2), new V3(-A2, 0, B2)];
    const pts = [c];
    const entry = dx !== 0 ? new V3(dx * A2, 0, c.z) : new V3(c.x, 0, dz * B2);
    pts.push(entry);
    let e = edge;
    let guard = 0;
    while (e !== 2 && guard++ < 5) {
      if (cw) {
        pts.push(corners[(e + 1) % 4].clone());
        e = (e + 1) % 4;
      } else {
        pts.push(corners[e].clone());
        e = (e + 3) % 4;
      }
    }
    pts.push(new V3(0, 0, B2));
    pts.push(new V3(0, 0, this.env.gateZ + 1));
    pts.push(new V3(0, 0, B + 40));
    const path = smoothPath(pts, 0.6);
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + path[i].distanceTo(path[i - 1]));
    car.mover = {
      kind: 'exit',
      path,
      cum,
      total: cum[cum.length - 1],
      seg: 0,
      s: 0,
      v: 0,
      revLen: sign < 0 ? Math.max(0, c.distanceTo(entry) - 0.45) : -1,
      tan: new V3(dx, 0, dz),
      puff: 0,
    };
    this.updateHud();
    this.checkCleared();
  }

  bumpCar(car, res) {
    car.state = 'bumping';
    this.clearHint();
    const [dx, dz] = DIRS[res.dir];
    car.mover = {
      kind: 'bump',
      t: 0,
      origin: car.group.position.clone(),
      dir: new V3(dx, 0, dz),
      D: res.dist + 0.1,
      tOut: 0.1 + res.dist * 0.055,
      hit: res.hit,
      done: false,
    };
    sfx.vroom(1.2);
  }

  onImpact(car, m) {
    const [hx, hy] = m.hit;
    const o = this.grid[hy * this.level.w + hx];
    const contact = car.group.position.clone().addScaledVector(m.dir, car.len / 2);
    contact.y = 0.5;
    if (o?.kind === 'car') {
      o.shake = 0.55;
      sfx.bump();
    } else if (o?.kind === 'cat') {
      o.jump = 0.5;
      sfx.hiss();
    } else if (o) {
      o.wobble = 0.6;
      sfx.bump();
    }
    car.shake = 0.3;
    this.shakeT = 0.25;
    this.sparks(contact);
    if (navigator.vibrate) navigator.vibrate(60);
    if (this.mode === 'rush') {
      this.rush.onBump(contact);
      return;
    }
    this.hearts = Math.max(0, this.hearts - 1);
    this.popup(contact, this.hearts > 0 ? '💥' : '💥💥', '#ff4d4d');
    const he = $('hearts');
    he.classList.remove('hurt');
    void he.offsetWidth;
    he.classList.add('hurt');
    this.updateHud();
    if (this.hearts <= 0) {
      this.finished = true;
      this.after(0.9, () => this.showFail());
    }
  }

  checkCleared() {
    if (this.mode === 'rush') return;
    const left = this.cars.filter((c) => c.state === 'parked' || c.state === 'bumping').length;
    if (left === 0 && !this.finished) {
      this.finished = true;
      this.setCraneMode(false);
      this.after(1.1, () => this.showWin());
    }
  }

  shooCat(cat) {
    if (cat.state !== 'idle') return;
    const { w, h } = this.level;
    const empty = [];
    for (let i = 0; i < w * h; i++) if (!this.grid[i]) empty.push(i);
    if (!empty.length) {
      cat.jump = 0.5;
      sfx.meow();
      return;
    }
    // Prefer somewhere not too close.
    empty.sort(() => Math.random() - 0.5);
    const far = empty.find((i) => Math.abs((i % w) - cat.x) + Math.abs(Math.floor(i / w) - cat.y) >= 2) ?? empty[0];
    const nx = far % w;
    const ny = Math.floor(far / w);
    this.grid[cat.y * w + cat.x] = null;
    this.grid[ny * w + nx] = cat;
    const from = cat.group.position.clone();
    const to = this.cellPos(nx, ny);
    cat.x = nx;
    cat.y = ny;
    cat.state = 'hop';
    cat.hop = { t: 0, from, to, dur: 0.35 + from.distanceTo(to) * 0.08 };
    cat.group.rotation.y = headingFor(to.x - from.x, to.z - from.z);
    this.clearHint();
    sfx.meow();
  }

  /* ------------------------------------------------------------------ */
  /* Power-ups                                                           */
  /* ------------------------------------------------------------------ */
  spend(cost) {
    if (this.save.coins < cost) {
      this.toast(`Need 🪙${cost} — clear lots to earn more!`);
      sfx.refuse();
      return false;
    }
    this.save.coins -= cost;
    this.persist();
    this.updateHud();
    return true;
  }

  findMove() {
    const parked = this.cars.filter((c) => c.state === 'parked');
    for (const c of parked) if (this.scan(c, 1).clear) return { car: c, sign: 1 };
    for (const c of parked) if (canReverse(c) && this.scan(c, -1).clear) return { car: c, sign: -1 };
    for (const c of parked) {
      for (const sign of canReverse(c) ? [1, -1] : [1]) {
        const res = this.scan(c, sign, true);
        if (res.clear) {
          const blocker = this.scan(c, sign);
          const o = blocker.hit && this.grid[blocker.hit[1] * this.level.w + blocker.hit[0]];
          if (o?.kind === 'cat') return { cat: o };
        }
      }
    }
    return null;
  }

  useHint() {
    if (this.finished || this.inputBlocked()) return;
    if (this.hint) {
      this.toast('Follow the arrow! ⬆️');
      return;
    }
    const mv = this.findMove();
    if (!mv) {
      this.toast('Hmm… wait for traffic to clear.');
      return;
    }
    if (!this.spend(HINT_COST)) return;
    sfx.coin();
    this.hint = mv;
    this.hintArrow.visible = true;
  }

  clearHint() {
    this.hint = null;
    if (this.hintArrow) this.hintArrow.visible = false;
  }

  setCraneMode(on) {
    this.craneMode = on;
    $('btn-crane').classList.toggle('active', on);
  }

  toggleCrane() {
    if (this.finished || this.inputBlocked()) return;
    if (this.craneMode) {
      this.setCraneMode(false);
      return;
    }
    if (this.save.coins < CRANE_COST) {
      this.spend(CRANE_COST);
      return;
    }
    this.setCraneMode(true);
    this.toast('🏗️ Tap any car to lift it out');
    sfx.tap();
  }

  liftCar(car) {
    if (!this.spend(CRANE_COST)) {
      this.setCraneMode(false);
      return;
    }
    this.setCraneMode(false);
    this.freeCells(car);
    car.state = 'lifted';
    this.clearHint();
    this.hideTip();
    const crane = buildCrane();
    crane.position.copy(car.group.position);
    crane.position.y = 14;
    crane.userData.cable.scale.y = 20;
    crane.userData.cable.position.y = 10;
    this.levelRoot.add(crane);
    car.mover = { kind: 'lift', t: 0, crane, origin: car.group.position.clone(), top: car.type === 'truck' ? 1.2 : 0.95 };
    sfx.crane();
    this.updateHud();
    this.checkCleared();
  }

  restart() {
    this.loadLevel(this.levelNum);
    sfx.tap();
  }

  /* ------------------------------------------------------------------ */
  /* Per-frame updates                                                   */
  /* ------------------------------------------------------------------ */
  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;

    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      t.t -= dt;
      if (t.t <= 0) {
        this.timers.splice(i, 1);
        t.fn();
      }
    }

    if (this.mode === 'rush') this.rush.update(dt);
    for (const car of this.cars) this.updateCar(car, dt);
    for (const cat of this.cats) this.updateCat(cat, dt);
    for (const o of this.obstacles) {
      if (o.intro < 1) {
        o.intro += dt * 2.5;
        const p = clamp01(o.intro);
        o.group.scale.setScalar(p <= 0 ? 0.001 : p < 1 ? easeOutBack(p) : 1);
      }
      if (o.wobble > 0) {
        o.wobble -= dt;
        o.group.rotation.z = Math.sin(this.time * 40) * 0.08 * o.wobble;
      } else o.group.rotation.z = 0;
    }

    this.updateGate(dt);
    this.updateHintArrow();
    this.updateParticles(dt);
    this.updateWeather(dt);

    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const s = this.shakeT * 0.25;
      this.camera.position.set(this.camBase.x + (Math.random() - 0.5) * s, this.camBase.y + (Math.random() - 0.5) * s, this.camBase.z);
    } else if (this.camBase) {
      this.camera.position.copy(this.camBase);
    }

    this.renderer.render(this.scene, this.camera);
  }

  after(t, fn) {
    this.timers.push({ t, fn });
  }

  updateCar(car, dt) {
    const g = car.group;
    if (car.intro < 1) {
      car.intro += dt * 2.2;
      const p = clamp01(car.intro);
      g.position.y = (1 - easeOutBounce(p)) * 4;
      if (car.intro >= 1) g.position.y = 0;
    }
    if (car.shake > 0) {
      car.shake -= dt;
      g.rotation.x = Math.sin(this.time * 45) * 0.09 * Math.max(0, car.shake) * 2;
    } else if (car.state !== 'exiting') g.rotation.x = 0;

    const m = car.mover;
    if (!m) return;
    if (m.kind === 'bump') {
      m.t += dt;
      let off;
      if (m.t < m.tOut) {
        const p = m.t / m.tOut;
        off = m.D * p * p;
      } else {
        if (!m.done) {
          m.done = true;
          this.onImpact(car, m);
        }
        const p = clamp01((m.t - m.tOut) / 0.3);
        off = m.D * (1 - easeInOut(p));
        if (p >= 1) {
          car.state = 'parked';
          car.mover = null;
          g.position.copy(m.origin);
          return;
        }
      }
      g.position.copy(m.origin).addScaledVector(m.dir, off);
    } else if (m.kind === 'exit') {
      this.updateExit(car, m, dt);
    } else if (m.kind === 'lift') {
      m.t += dt;
      const cr = m.crane;
      if (m.t < 0.5) {
        const p = easeInOut(m.t / 0.5);
        cr.position.y = 14 + (m.top - 14) * p;
      } else if (m.t < 0.7) {
        cr.position.y = m.top;
      } else {
        const p = clamp01((m.t - 0.7) / 1.3);
        const y = m.top + easeInOut(p) * 14;
        cr.position.y = y;
        g.position.y = y - m.top;
        const swing = Math.sin(m.t * 6) * 0.12 * (1 - p);
        g.rotation.x = swing;
        g.rotation.y = car.heading + p * 1.2;
        if (p >= 1) {
          this.levelRoot.remove(g, cr);
          car.state = 'gone';
          car.mover = null;
        }
      }
    }
  }

  updateExit(car, m, dt) {
    const g = car.group;
    let vmax = car.type === 'truck' ? 8 : 10.5;
    for (const o of this.cars) {
      if (o === car || o.state !== 'exiting') continue;
      const dx = o.group.position.x - g.position.x;
      const dz = o.group.position.z - g.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-3 || d > 3.5) continue;
      const ahead = (dx * m.tan.x + dz * m.tan.z) / d;
      const same = o.mover ? m.tan.dot(o.mover.tan) : 0;
      const gap = d - (car.len + o.len) * 0.5;
      if (ahead > 0.75 && same > 0.3 && o.mover && o.mover.s < o.mover.total) {
        vmax = Math.min(vmax, Math.max(0, gap - 0.15) * 7 + (gap > 0.3 ? o.mover.v * 0.6 : 0));
      }
    }
    m.v = Math.min(vmax, m.v + 26 * dt);
    m.s += m.v * dt;
    if (m.s >= m.total) {
      this.levelRoot.remove(g);
      car.state = 'gone';
      car.mover = null;
      return;
    }
    while (m.seg < m.cum.length - 2 && m.cum[m.seg + 1] < m.s) m.seg++;
    const a = m.path[m.seg];
    const b = m.path[m.seg + 1];
    const t = (m.s - m.cum[m.seg]) / Math.max(1e-6, m.cum[m.seg + 1] - m.cum[m.seg]);
    const y = g.position.y;
    g.position.lerpVectors(a, b, t);
    g.position.y = y;
    m.tan.subVectors(b, a).normalize();
    const target = headingFor(m.tan.x, m.tan.z) + (m.s < m.revLen ? Math.PI : 0);
    car.heading = lerpAngle(car.heading, target, 1 - Math.exp(-14 * dt));
    g.rotation.y = car.heading;
    // little nose-lift on acceleration
    g.rotation.x = 0;
    m.puff -= dt;
    if (m.puff <= 0 && m.v > 1.5 && m.s < m.total - 8) {
      m.puff = 0.07;
      const back = new V3(-Math.cos(car.heading), 0, Math.sin(car.heading)).multiplyScalar(car.len / 2);
      this.puff(g.position.clone().add(back).setY(0.2));
    }
  }

  updateCat(cat, dt) {
    const g = cat.group;
    if (cat.intro < 1) {
      cat.intro += dt * 3;
      const p = clamp01(cat.intro);
      g.scale.setScalar(Math.max(0.001, p));
    }
    g.userData.tail.rotation.x = Math.sin(this.time * 3 + cat.phase) * 0.5;
    g.userData.head.rotation.y = Math.sin(this.time * 0.7 + cat.phase) * 0.4;
    if (cat.state === 'hop') {
      const h = cat.hop;
      h.t += dt;
      const p = clamp01(h.t / h.dur);
      g.position.lerpVectors(h.from, h.to, easeInOut(p));
      g.position.y = Math.sin(p * Math.PI) * 0.9;
      if (p >= 1) {
        cat.state = 'idle';
        g.position.y = 0;
      }
    } else if (cat.jump > 0) {
      cat.jump -= dt;
      g.position.y = Math.abs(Math.sin(cat.jump * 12)) * 0.25;
      if (cat.jump <= 0) g.position.y = 0;
    } else {
      g.scale.y = cat.intro >= 1 ? 1 + Math.sin(this.time * 2.5 + cat.phase) * 0.03 : g.scale.y;
    }
  }

  updateGate(dt) {
    if (!this.env) return;
    let open = false;
    for (const c of this.cars) {
      if (c.state !== 'exiting') continue;
      const p = c.group.position;
      if (Math.abs(p.x) < 2.6 && Math.abs(p.z - this.env.gateZ) < 2.4) open = true;
    }
    const arm = this.env.armPivot;
    const target = open ? 1.35 : 0;
    arm.rotation.z += (target - arm.rotation.z) * (1 - Math.exp(-(open ? 18 : 5) * dt));
  }

  updateHintArrow() {
    const h = this.hint;
    if (!h) return;
    const a = this.hintArrow;
    const bob = Math.sin(this.time * 6);
    if (h.cat) {
      a.position.copy(h.cat.group.position).setY(1.1 + bob * 0.12);
      a.rotation.set(0, 0, -Math.PI / 2);
      return;
    }
    const c = h.car;
    if (c.state !== 'parked') {
      this.clearHint();
      return;
    }
    const d = h.sign > 0 ? c.dir : (c.dir + 2) % 4;
    const [dx, dz] = DIRS[d];
    a.position.copy(c.group.position).add(new V3(dx, 0, dz).multiplyScalar(0.25 + bob * 0.15));
    a.position.y = c.type === 'truck' ? 1.6 : 1.25;
    a.rotation.set(0, headingFor(dx, dz), 0);
  }

  updateWeather(dt) {
    const w = this.weather;
    if (!w) return;
    const pos = w.pts.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 3) {
      if (w.kind === 'fireflies') {
        arr[i] += Math.sin(this.time * 0.8 + i) * dt * 0.3;
        arr[i + 1] = 0.6 + Math.sin(this.time * 0.6 + i * 0.37) * 0.5 + (i % 7) * 0.12;
        arr[i + 2] += Math.cos(this.time * 0.7 + i) * dt * 0.3;
        continue;
      }
      arr[i + 1] -= w.speed * dt * (0.7 + (i % 5) * 0.12);
      arr[i] += Math.sin(this.time + i) * dt * (w.kind === 'leaves' ? 0.6 : 0.2);
      if (arr[i + 1] < 0) {
        arr[i + 1] = 10;
        arr[i] = (Math.random() * 2 - 1) * w.sx;
        arr[i + 2] = (Math.random() * 2 - 1) * w.sz;
      }
    }
    pos.needsUpdate = true;
    if (w.kind === 'fireflies') w.pts.material.opacity = 0.55 + Math.sin(this.time * 3) * 0.25;
  }

  /* ------------------------------------------------------------------ */
  /* Particles                                                           */
  /* ------------------------------------------------------------------ */
  addParticle(mesh, opts) {
    this.fx.add(mesh);
    this.particles.push({ mesh, life: opts.life, max: opts.life, vel: opts.vel || new V3(), gravity: opts.gravity ?? 0, spin: opts.spin || new V3(), grow: opts.grow ?? 0, fade: opts.fade ?? true });
  }

  removeParticle(p) {
    this.fx.remove(p.mesh);
    p.mesh.material.dispose();
  }

  puff(pos) {
    if (!this._puffGeo) this._puffGeo = new THREE.IcosahedronGeometry(0.1, 0);
    const m = new THREE.Mesh(this._puffGeo, new THREE.MeshBasicMaterial({ color: this.theme.night ? 0x8890a8 : 0xe9e9ef, transparent: true, opacity: 0.7, depthWrite: false }));
    m.position.copy(pos);
    this.addParticle(m, { life: 0.6, vel: new V3((Math.random() - 0.5) * 0.4, 0.6, (Math.random() - 0.5) * 0.4), grow: 2.2 });
  }

  sparks(pos) {
    if (!this._sparkGeo) this._sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(this._sparkGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd23f : 0xffffff, transparent: true }));
      m.position.copy(pos);
      const a = Math.random() * Math.PI * 2;
      this.addParticle(m, { life: 0.45, vel: new V3(Math.cos(a) * 3, 2 + Math.random() * 2, Math.sin(a) * 3), gravity: 12 });
    }
  }

  confetti() {
    if (!this._confGeo) this._confGeo = new THREE.PlaneGeometry(0.14, 0.08);
    const colors = [0xff5a5f, 0xffc93c, 0x2ec4b6, 0x3d8bff, 0x9b5de5, 0xf15bb5];
    for (let i = 0; i < 170; i++) {
      const m = new THREE.Mesh(this._confGeo, new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, transparent: true }));
      m.position.set((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2);
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 4;
      this.addParticle(m, {
        life: 2.6 + Math.random(),
        vel: new V3(Math.cos(a) * s, 8 + Math.random() * 6, Math.sin(a) * s),
        gravity: 9,
        spin: new V3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
      });
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.removeParticle(p);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      if (p.gravity > 8) p.vel.multiplyScalar(1 - dt * 1.2); // confetti drag
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      if (p.grow) p.mesh.scale.multiplyScalar(1 + p.grow * dt);
      if (p.fade) p.mesh.material.opacity = Math.min(1, (p.life / p.max) * 1.5) * (p.grow ? 0.7 : 1);
    }
  }

  /* ------------------------------------------------------------------ */
  /* HUD / UI                                                            */
  /* ------------------------------------------------------------------ */
  bindUI() {
    $('btn-menu').addEventListener('click', () => {
      sfx.tap();
      this.showMenu();
    });
    $('btn-restart').addEventListener('click', () => {
      if (!$('overlay').classList.contains('hidden')) return;
      this.restart();
    });
    $('btn-hint').addEventListener('click', () => this.useHint());
    $('btn-crane').addEventListener('click', () => this.toggleCrane());

    // Rush Hour on-screen controls (with hold-to-repeat for steering).
    document.querySelectorAll('#rush-controls .ctl').forEach((b) => {
      const act = b.dataset.act;
      let timer = null;
      const stop = () => {
        clearTimeout(timer);
        clearInterval(timer);
        timer = null;
        if (act === 'soft') this.rush.setSoft(false);
        b.classList.remove('held');
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        sfx.unlock();
        b.classList.add('held');
        const r = this.rush;
        if (act === 'left' || act === 'right') {
          const dx = act === 'left' ? -1 : 1;
          r.move(dx);
          timer = setTimeout(() => (timer = setInterval(() => r.move(dx), 65)), 170);
        } else if (act === 'soft') r.setSoft(true);
        else if (act === 'rotate') r.rotate(1);
        else if (act === 'drop') r.hardDrop();
      });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  updateHud() {
    if (this.mode === 'rush') {
      this.rush.hud();
      return;
    }
    const left = this.cars.filter((c) => c.state === 'parked' || c.state === 'bumping').length;
    $('hearts').textContent = '❤️'.repeat(this.hearts) + '🤍'.repeat(MAX_HEARTS - this.hearts);
    $('coins').textContent = `🪙 ${this.save.coins}`;
    $('level-label').textContent = `Level ${this.levelNum}`;
    $('theme-name').innerHTML = `${this.theme.name} · <span class="diff diff-${this.difficulty.toLowerCase()}">${this.difficulty}</span>`;
    $('cars-left').textContent = left ? `🚗 ${left} to go` : '🎉 Lot cleared!';
    $('btn-hint').classList.toggle('disabled', this.save.coins < HINT_COST);
    $('btn-crane').classList.toggle('disabled', this.save.coins < CRANE_COST);
  }

  toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  popup(worldPos, text, color = '#23304a') {
    const v = worldPos.clone().project(this.camera);
    const el = document.createElement('div');
    el.className = 'popup';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${((v.x + 1) / 2) * window.innerWidth}px`;
    el.style.top = `${((1 - v.y) / 2) * window.innerHeight}px`;
    $('popups').appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  pickTip() {
    const lv = this.level;
    const seen = this.save.seen;
    let key = null;
    if (this.levelNum === 1) key = 'tap';
    else if (this.levelNum === 2) key = 'reverse';
    else if (lv.cats.length && !seen.cat) key = 'cat';
    else if (lv.cars.some((c) => c.type === 'truck') && !seen.truck) key = 'truck';
    else if (lv.cars.some((c) => c.type === 'micro') && !seen.micro) key = 'micro';
    this.tipKey = key;
    if (key) {
      seen[key] = true;
      this.persist();
    }
    this.refreshTip();
  }

  refreshTip() {
    const tip = $('tip');
    if (this.tipKey && $('overlay').classList.contains('hidden')) {
      tip.innerHTML = TIPS[this.tipKey];
      tip.classList.remove('hidden');
    } else tip.classList.add('hidden');
  }

  hideTip() {
    // Keep the "reverse" tip around until the player has actually used it once.
    if (this.tipKey === 'reverse' && this.exitsThisLevel < 2) return;
    this.tipKey = null;
    this.refreshTip();
  }

  openOverlay(html, { clear = false } = {}) {
    $('panel').innerHTML = html;
    $('overlay').classList.remove('hidden');
    $('overlay').classList.toggle('clear', clear);
    this.setCraneMode(false);
    this.refreshTip();
  }

  closeOverlay() {
    $('overlay').classList.add('hidden');
    $('hud').classList.remove('hidden');
    this.refreshTip();
    this.fitCamera();
  }

  startRush() {
    sfx.unlock();
    sfx.tap();
    this.save.mode = 'rush';
    this.persist();
    this.rush.start();
    this.closeOverlay();
  }

  showMenu() {
    const s = this.save;
    const maxShown = Math.max(10, Math.ceil((s.unlocked + 1) / 5) * 5);
    let grid = '';
    for (let i = 1; i <= maxShown; i++) {
      const locked = i > s.unlocked;
      const st = s.stars[i] || 0;
      const cur = this.mode === 'classic' && i === this.levelNum;
      grid += `<button class="lvl ${cur ? 'current' : ''} ${locked ? 'locked' : ''}" data-lvl="${i}" ${locked ? 'disabled' : ''}>${locked ? '🔒' : i}<small>${locked ? '' : '★'.repeat(st) + '☆'.repeat(3 - st)}</small></button>`;
    }
    const rushLive = this.mode === 'rush' && this.rush.active && !this.rush.over;
    const classicLive = this.mode === 'classic' && this.exitsThisLevel > 0;
    const classicLevel = this.mode === 'classic' ? this.levelNum : s.current;
    this.openOverlay(`
      <div class="logo-cars">🚗🚙🚕🚚</div>
      <h1>Gridlock<span class="sub">Getaway</span></h1>
      <div class="mode-card featured">
        <div class="mode-title">🚦 Rush Hour <span class="badge">NEW</span></div>
        <p>Cars keep pouring in. Steer them into place, fill a row to tow it away — and don’t let the lot overflow.</p>
        <div class="best">🏆 Best ${(s.rushBest || 0).toLocaleString()}${s.rushBestLines ? ` · ${s.rushBestLines} rows` : ''}</div>
        <button class="big-btn" id="m-rush">${rushLive ? '▶ Resume Rush Hour' : '▶ Play Rush Hour'}</button>
        ${rushLive ? '<button class="big-btn secondary" id="m-rush-new">↻ New Rush Hour game</button>' : ''}
      </div>
      <div class="mode-card">
        <div class="mode-title">🧩 Classic Lots</div>
        <p>Untangle a jammed lot one car at a time — without a single fender-bender.</p>
        <button class="big-btn secondary" id="m-play">▶ ${classicLive ? 'Resume' : 'Play'} · Level ${classicLevel}</button>
        <div class="level-grid">${grid}</div>
      </div>
      <div class="how">
        <div><b>Rush Hour</b></div>
        <div>◀ ▶ or drag to steer · ⟳ or tap to turn · ⤓ or flick down to park</div>
        <div>⌨️ ← → steer · ↑ turn · ↓ soft drop · space to park</div>
        <div>▤ A full row gets towed · 🪝 tow trucks haul off what they land on</div>
        <div>🎟️ Tap a parked car to drive it out — costs a ticket, rows earn them</div>
        <div><b>Classic</b></div>
        <div>👆 Tap to drive forward · 👉 swipe to reverse · 💥 bumps cost ❤️</div>
      </div>
      <div class="toggles">
        <button class="chip" id="m-sound">${s.sound ? '🔊 Sound on' : '🔇 Sound off'}</button>
        <button class="chip" id="m-reset">↺ Reset progress</button>
      </div>
      <div class="footer">Made with three.js · <a href="${REPO_URL}" target="_blank" rel="noopener">source on GitHub</a></div>
    `);
    $('m-rush').onclick = () => {
      if (rushLive) {
        sfx.tap();
        this.closeOverlay();
      } else this.startRush();
    };
    if ($('m-rush-new')) $('m-rush-new').onclick = () => this.startRush();
    $('m-play').onclick = () => {
      sfx.unlock();
      sfx.tap();
      if (this.mode !== 'classic') this.loadLevel(classicLevel);
      this.save.mode = 'classic';
      this.persist();
      this.closeOverlay();
    };
    $('m-sound').onclick = () => {
      s.sound = !s.sound;
      sfx.setEnabled(s.sound);
      this.persist();
      $('m-sound').textContent = s.sound ? '🔊 Sound on' : '🔇 Sound off';
      sfx.tap();
    };
    $('m-reset').onclick = () => {
      if (!confirm('Reset all progress, stars, coins and best score?')) return;
      this.save = { unlocked: 1, current: 1, coins: 60, stars: {}, seen: {}, sound: s.sound };
      this.persist();
      this.loadLevel(1);
      this.showMenu();
    };
    $('panel')
      .querySelectorAll('.lvl:not(.locked)')
      .forEach((b) =>
        b.addEventListener('click', () => {
          sfx.unlock();
          sfx.tap();
          const n = Number(b.dataset.lvl);
          this.save.current = n;
          this.save.mode = 'classic';
          this.persist();
          this.loadLevel(n);
          this.closeOverlay();
        }),
      );
  }

  showWin() {
    const n = this.levelNum;
    const stars = this.hearts;
    const reward = 10 + stars * 5;
    const s = this.save;
    s.coins += reward;
    s.stars[n] = Math.max(s.stars[n] || 0, stars);
    s.unlocked = Math.max(s.unlocked, n + 1);
    s.current = n + 1;
    this.persist();
    this.updateHud();
    sfx.win();
    this.confetti();
    const nextTheme = THEMES[Math.floor(n / 5) % THEMES.length];
    const newArea = n % 5 === 0;
    const line = stars === 3 ? WIN_LINES[n % WIN_LINES.length] : stars === 2 ? 'Just a tiny scrape. Nobody saw.' : 'Phew — that was close!';
    this.openOverlay(
      `
      <h2>Lot cleared! 🎉</h2>
      <div class="stars">${[0, 1, 2].map(() => '<span>⭐</span>').join('')}</div>
      <p class="reward">+${reward} 🪙</p>
      <p>${line}</p>
      ${newArea ? `<p><b>New area unlocked:</b> ${nextTheme.name}</p>` : ''}
      <button class="big-btn" id="w-next">Next level →</button>
      <button class="big-btn secondary" id="w-replay">${stars < 3 ? '↻ Replay for ⭐⭐⭐' : '↻ Replay'}</button>
    `,
      { clear: true },
    );
    const spans = $('panel').querySelectorAll('.stars span');
    for (let i = 0; i < stars; i++) {
      setTimeout(() => {
        spans[i]?.classList.add('on');
        sfx.star(i);
      }, 450 + i * 280);
    }
    const c = $('coins');
    c.classList.remove('bump');
    void c.offsetWidth;
    c.classList.add('bump');
    $('w-next').onclick = () => {
      sfx.tap();
      this.loadLevel(n + 1);
      this.closeOverlay();
    };
    $('w-replay').onclick = () => {
      sfx.tap();
      this.loadLevel(n);
      this.closeOverlay();
    };
  }

  showFail() {
    sfx.fail();
    const canContinue = this.save.coins >= CONTINUE_COST;
    this.openOverlay(`
      <h2>Gridlocked! 😵</h2>
      <p>Three fender-benders. The parking attendant is <i>not</i> amused.</p>
      <button class="big-btn gold" id="f-continue" ${canContinue ? '' : 'disabled'}>❤️ Keep going · 🪙${CONTINUE_COST}</button>
      <button class="big-btn" id="f-retry">↻ Try again</button>
    `);
    $('f-retry').onclick = () => {
      sfx.tap();
      this.loadLevel(this.levelNum);
      this.closeOverlay();
    };
    $('f-continue').onclick = () => {
      if (!this.spend(CONTINUE_COST)) return;
      sfx.coin();
      this.hearts = 1;
      this.finished = false;
      this.updateHud();
      this.closeOverlay();
    };
  }
}
