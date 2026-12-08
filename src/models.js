import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const THEMES = [
  {
    name: 'Sunny Suburbs',
    sky: 0xa8dcff,
    ground: 0x86cf6e,
    lot: 0x5c6270,
    road: 0x434852,
    line: 0xffffff,
    trees: [0x3fa34d, 0x5bbf5a, 0x2f8f43],
    trunk: 0x8a5a3b,
    treeStyle: 'round',
    sun: 2.4,
    hemi: [0xffffff, 0x6d8a5a, 1.2],
    night: false,
  },
  {
    name: 'Seaside Boardwalk',
    sky: 0x8ee6ff,
    ground: 0xf1d99a,
    lot: 0x667080,
    road: 0x4a5160,
    line: 0xffffff,
    trees: [0x2fb36b, 0x41c47b],
    trunk: 0xa8774e,
    treeStyle: 'palm',
    sun: 2.6,
    hemi: [0xffffff, 0xc9b27a, 1.2],
    night: false,
    water: 0x2fb8e8,
  },
  {
    name: 'Autumn Avenue',
    sky: 0xffd9b0,
    ground: 0xb3b25a,
    lot: 0x5f5d66,
    road: 0x45434c,
    line: 0xfff4e0,
    trees: [0xe8862e, 0xd2502b, 0xf2b33d, 0xb8402a],
    trunk: 0x6e4630,
    treeStyle: 'round',
    sun: 2.2,
    hemi: [0xfff0dd, 0x8a6a40, 1.15],
    night: false,
    leaves: true,
  },
  {
    name: 'Snowy Plaza',
    sky: 0xd6e8f5,
    ground: 0xf3f7fb,
    lot: 0x6b7280,
    road: 0x50565f,
    line: 0xffffff,
    trees: [0x2f7a5a, 0x3d8f6b],
    trunk: 0x6b4a33,
    treeStyle: 'pine',
    sun: 2.0,
    hemi: [0xf0f6ff, 0x9fb0c0, 1.35],
    night: false,
    snow: true,
  },
  {
    name: 'Neon Nights',
    sky: 0x161a33,
    ground: 0x203a35,
    lot: 0x30343f,
    road: 0x23262e,
    line: 0x7cf2ff,
    trees: [0x1f6b55, 0x26806a],
    trunk: 0x3f2d24,
    treeStyle: 'pine',
    sun: 0.9,
    hemi: [0xa8b4ff, 0x2a3048, 1.05],
    night: true,
  },
];

export const CAR_COLORS = [0xff5a5f, 0x3d8bff, 0xffc93c, 0x2ec4b6, 0x9b5de5, 0xff8c42, 0x00bbf9, 0xf15bb5, 0x7bd389, 0xf4f1de];

function cached(o) {
  o.userData.cached = true;
  return o;
}

const geoCache = new Map();
function rbox(w, h, d, r = 0.08, seg = 3) {
  const k = `${w}|${h}|${d}|${r}|${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, cached(new RoundedBoxGeometry(w, h, d, seg, r)));
  return geoCache.get(k);
}
function box(w, h, d) {
  const k = `box|${w}|${h}|${d}`;
  if (!geoCache.has(k)) geoCache.set(k, cached(new THREE.BoxGeometry(w, h, d)));
  return geoCache.get(k);
}

const matCache = new Map();
export function mat(color, opts = {}) {
  const k = `${color}|${JSON.stringify(opts)}`;
  if (!matCache.has(k)) matCache.set(k, cached(new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...opts })));
  return matCache.get(k);
}

function mesh(geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  return m;
}

const wheelGeo = cached(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 16).rotateX(Math.PI / 2));
const hubGeo = cached(new THREE.CylinderGeometry(0.07, 0.07, 0.13, 8).rotateX(Math.PI / 2));
const bubbleGeo = cached(new THREE.SphereGeometry(0.3, 18, 12));

function addWheels(g, xs, zHalf, scale = 1) {
  const tire = mat(0x1d1f24, { roughness: 0.9 });
  const hub = mat(0xd9dde3, { roughness: 0.3, metalness: 0.4 });
  for (const x of xs) {
    for (const s of [-1, 1]) {
      const w = mesh(wheelGeo, tire, x, 0.15 * scale, s * zHalf);
      w.scale.setScalar(scale);
      const h = mesh(hubGeo, hub, x, 0.15 * scale, s * zHalf, false);
      h.scale.setScalar(scale);
      g.add(w, h);
    }
  }
}

function addLights(g, x, y, z, night, size = 1) {
  const head = mat(0xfff6c8, { emissive: 0xfff2a8, emissiveIntensity: night ? 2.2 : 0.6 });
  const tail = mat(0xff3b3b, { emissive: 0xff2020, emissiveIntensity: night ? 1.6 : 0.45 });
  for (const s of [-1, 1]) {
    g.add(mesh(box(0.05, 0.08 * size, 0.15 * size), head, x, y, s * z, false));
    g.add(mesh(box(0.05, 0.07 * size, 0.13 * size), tail, -x, y, s * z, false));
  }
}

/** Vehicle facing local +X. Origin at ground under the vehicle's center. */
export function buildVehicle(type, color, { night = false, accessory = null } = {}) {
  const g = new THREE.Group();
  const paint = mat(color, { roughness: 0.38, metalness: 0.05 });
  const glass = mat(0x1d2a3a, { roughness: 0.12, metalness: 0.35 });
  const trim = mat(0x2a2d33, { roughness: 0.8 });

  if (type === 'car') {
    const L = 1.76;
    g.add(mesh(rbox(L, 0.3, 0.8, 0.12), paint, 0, 0.32, 0));
    g.add(mesh(rbox(L + 0.04, 0.08, 0.82, 0.03), trim, 0, 0.2, 0));
    g.add(mesh(rbox(0.94, 0.3, 0.68, 0.1), glass, -0.12, 0.56, 0));
    g.add(mesh(rbox(0.84, 0.07, 0.66, 0.03), paint, -0.14, 0.72, 0));
    addWheels(g, [0.56, -0.56], 0.37);
    addLights(g, L / 2 + 0.005, 0.36, 0.25, night);
    if (accessory === 'taxi') {
      g.add(mesh(rbox(0.22, 0.1, 0.4, 0.03), mat(0xffffff, { emissive: 0xffe066, emissiveIntensity: 0.4 }), -0.14, 0.8, 0));
    } else if (accessory === 'surf') {
      const board = mesh(rbox(1.3, 0.04, 0.3, 0.02, 2), mat(0xfff1c1), -0.1, 0.8, 0);
      g.add(board);
    } else if (accessory === 'stripe') {
      g.add(mesh(rbox(L + 0.01, 0.31, 0.14, 0.02), mat(0xffffff, { roughness: 0.4 }), 0, 0.32, 0));
    } else if (accessory === 'tow') {
      // Amber light bar + towing boom with a hook at the back.
      const amber = mat(0xffa21f, { emissive: 0xff8a00, emissiveIntensity: 1.4 });
      g.add(mesh(rbox(0.16, 0.08, 0.62, 0.03), amber, 0.02, 0.8, 0, false));
      const steel = mat(0x3a3f4b, { roughness: 0.5, metalness: 0.4 });
      const boom = mesh(box(0.7, 0.08, 0.1), steel, -0.62, 0.72, 0);
      boom.rotation.z = -0.45;
      g.add(boom);
      g.add(mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 12, Math.PI * 1.4), mat(0xffc93c, { metalness: 0.5 }), -0.98, 0.5, 0, false));
    }
  } else if (type === 'micro') {
    const L = 0.84;
    g.add(mesh(rbox(L, 0.3, 0.72, 0.14), paint, 0, 0.3, 0));
    const bubble = mesh(bubbleGeo, glass, -0.06, 0.42, 0);
    bubble.scale.set(0.95, 0.62, 1.0);
    g.add(bubble);
    const cap = mesh(bubbleGeo, paint, -0.08, 0.54, 0);
    cap.scale.set(0.7, 0.36, 0.76);
    g.add(cap);
    addWheels(g, [0.24, -0.24], 0.32, 0.8);
    addLights(g, L / 2 + 0.005, 0.34, 0.22, night, 0.8);
  } else {
    // truck
    const L = 2.78;
    g.add(mesh(rbox(L, 0.16, 0.72, 0.04), trim, 0, 0.24, 0));
    const cabX = L / 2 - 0.4;
    g.add(mesh(rbox(0.8, 0.62, 0.8, 0.12), paint, cabX, 0.6, 0));
    g.add(mesh(rbox(0.06, 0.26, 0.68, 0.02), glass, L / 2 - 0.01, 0.74, 0));
    const cargoLen = L - 0.88;
    const cargoX = -L / 2 + cargoLen / 2;
    const cargoColor = accessory === 'tanker' ? 0xc9d1d9 : 0xf7f7f2;
    g.add(mesh(rbox(cargoLen, 0.82, 0.84, 0.08), mat(cargoColor, { roughness: 0.5 }), cargoX, 0.7, 0));
    g.add(mesh(rbox(cargoLen + 0.01, 0.14, 0.85, 0.02), paint, cargoX, 0.62, 0));
    // "no reverse" chevrons on the roof so the player can read it at a glance
    const chev = mat(color, { roughness: 0.4 });
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Group();
      const a = mesh(box(0.06, 0.02, 0.3), chev, 0, 0, 0.1, false);
      a.rotation.y = -0.75;
      const b = mesh(box(0.06, 0.02, 0.3), chev, 0, 0, -0.1, false);
      b.rotation.y = 0.75;
      c.add(a, b);
      c.position.set(cargoX - 0.45 + i * 0.4, 1.12, 0);
      g.add(c);
    }
    addWheels(g, [L / 2 - 0.42, -0.25, -L / 2 + 0.38], 0.37);
    addLights(g, L / 2 + 0.005, 0.38, 0.27, night);
  }
  g.traverse((o) => {
    if (o.isMesh) o.receiveShadow = false;
  });
  return g;
}

export function buildCat(color = 0xf29b38) {
  const g = new THREE.Group();
  const fur = mat(color, { roughness: 0.85 });
  const belly = mat(0xfff3e0, { roughness: 0.9 });
  const dark = mat(0x1b1b1b, { roughness: 0.3 });
  const pink = mat(0xff8fa3);
  g.add(mesh(rbox(0.38, 0.2, 0.22, 0.08), fur, 0, 0.2, 0));
  g.add(mesh(rbox(0.2, 0.08, 0.18, 0.03), belly, 0.02, 0.12, 0, false));
  const head = new THREE.Group();
  head.position.set(0.22, 0.32, 0);
  head.add(mesh(rbox(0.22, 0.19, 0.22, 0.08), fur));
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.05, 0.1, 4), fur, -0.02, 0.13, s * 0.06);
    ear.rotation.y = Math.PI / 4;
    head.add(ear);
    head.add(mesh(new THREE.SphereGeometry(0.024, 8, 6), dark, 0.11, 0.02, s * 0.05, false));
  }
  head.add(mesh(new THREE.SphereGeometry(0.018, 6, 4), pink, 0.115, -0.03, 0, false));
  g.add(head);
  for (const [x, z] of [[0.12, 0.07], [0.12, -0.07], [-0.12, 0.07], [-0.12, -0.07]]) {
    g.add(mesh(box(0.06, 0.12, 0.06), fur, x, 0.06, z));
  }
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.18, 0.24, 0);
  const tail = mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.3, 6), fur, 0, 0.13, 0);
  tailPivot.add(tail);
  tailPivot.rotation.z = 0.5;
  g.add(tailPivot);
  g.userData.tail = tailPivot;
  g.userData.head = head;
  return g;
}

function buildTree(theme, R, scale = 1) {
  const g = new THREE.Group();
  const trunkMat = mat(theme.trunk, { roughness: 0.9 });
  const leafMat = mat(theme.trees[Math.floor(R() * theme.trees.length)], { roughness: 0.8, flatShading: true });
  if (theme.treeStyle === 'palm') {
    const trunk = mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.5, 6), trunkMat, 0.1, 0.75, 0);
    trunk.rotation.z = -0.12;
    g.add(trunk);
    for (let i = 0; i < 6; i++) {
      const leaf = mesh(new THREE.ConeGeometry(0.12, 0.9, 4), leafMat, 0, 0, 0);
      const pivot = new THREE.Group();
      pivot.position.set(0.2, 1.5, 0);
      leaf.position.set(0, 0.45, 0);
      pivot.add(leaf);
      pivot.rotation.set(0, (i / 6) * Math.PI * 2, 1.9);
      pivot.rotation.order = 'YZX';
      g.add(pivot);
    }
  } else if (theme.treeStyle === 'pine') {
    g.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 6), trunkMat, 0, 0.2, 0));
    for (let i = 0; i < 3; i++) {
      g.add(mesh(new THREE.ConeGeometry(0.5 - i * 0.12, 0.6, 7), leafMat, 0, 0.55 + i * 0.32, 0));
      if (theme.snow) g.add(mesh(new THREE.ConeGeometry(0.28 - i * 0.07, 0.2, 7), mat(0xffffff, { roughness: 1 }), 0, 0.78 + i * 0.32, 0, false));
    }
  } else {
    g.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.6, 6), trunkMat, 0, 0.3, 0));
    const crown = mesh(new THREE.IcosahedronGeometry(0.45, 0), leafMat, 0, 0.9, 0);
    crown.rotation.set(R() * 3, R() * 3, 0);
    g.add(crown);
    if (R() < 0.6) g.add(mesh(new THREE.IcosahedronGeometry(0.3, 0), leafMat, 0.22, 1.2, 0.1));
  }
  g.scale.setScalar(scale);
  g.rotation.y = R() * Math.PI * 2;
  return g;
}

export function buildObstacle(kind, theme, R) {
  const g = new THREE.Group();
  if (kind === 'tree') {
    g.add(mesh(rbox(0.86, 0.2, 0.86, 0.05), mat(0xb8b2a7, { roughness: 0.9 }), 0, 0.1, 0));
    g.add(mesh(box(0.72, 0.04, 0.72), mat(0x6b4a2f, { roughness: 1 }), 0, 0.2, 0, false));
    const t = buildTree(theme, R, 0.85);
    t.position.y = 0.2;
    g.add(t);
  } else {
    const orange = mat(0xff7a1a, { roughness: 0.5 });
    const white = mat(0xffffff, { roughness: 0.5 });
    for (const [x, z] of [[-0.2, -0.2], [0.2, 0.2], [0.2, -0.2], [-0.2, 0.2]].slice(0, 2 + Math.floor(R() * 3))) {
      g.add(mesh(box(0.3, 0.04, 0.3), orange, x, 0.02, z));
      g.add(mesh(new THREE.ConeGeometry(0.11, 0.42, 12), orange, x, 0.25, z));
      g.add(mesh(new THREE.CylinderGeometry(0.075, 0.088, 0.07, 12), white, x, 0.26, z, false));
    }
  }
  return g;
}

/**
 * Lot + ring road + exit gate + scenery. Returns refs needed for animation.
 * Lot spans x in [-w/2, w/2], z in [-h/2, h/2]. Ring road centerline at A/B.
 */
export function buildEnvironment(w, h, theme, R, { entry = false } = {}) {
  const g = new THREE.Group();
  const A = w / 2 + 0.95;
  const B = h / 2 + 0.95;
  const roadHalf = 0.78;

  const plane = (pw, ph, material, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  plane(300, 300, mat(theme.ground, { roughness: 1 }), 0, -0.02, 0);
  if (theme.water) {
    const water = plane(300, 120, mat(theme.water, { roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.95 }), 0, -0.01, -B - 66);
    water.userData.water = true;
  }

  const roadMat = mat(theme.road, { roughness: 0.95 });
  plane((A + roadHalf) * 2, (B + roadHalf) * 2, roadMat, 0, 0, 0);
  plane(1.7, 60, roadMat, 0, 0, B + 30);
  plane(w, h, mat(theme.lot, { roughness: 0.9 }), 0, 0.006, 0);

  // Curb around the outside of the ring road (with a gap for the exit).
  const curbMat = mat(theme.night ? 0x59607a : 0xd8d4cc, { roughness: 0.8 });
  const ox = A + roadHalf + 0.08;
  const oz = B + roadHalf + 0.08;
  const curb = (cw, cd, x, z) => {
    const m = mesh(box(cw, 0.1, cd), curbMat, x, 0.05, z);
    m.receiveShadow = true;
    g.add(m);
  };
  const gapTop = 0.9;
  if (entry) {
    // Entrance road coming in from the top (Rush Hour mode).
    plane(1.7, 60, roadMat, 0, 0, -B - 30);
    curb(ox - gapTop, 0.16, -(gapTop + (ox - gapTop) / 2), -oz);
    curb(ox - gapTop, 0.16, gapTop + (ox - gapTop) / 2, -oz);
    const archMat = mat(0x2ec4b6, { roughness: 0.5 });
    for (const sx of [-1, 1]) g.add(mesh(box(0.14, 1.5, 0.14), mat(0xf3efe6), sx * 1.05, 0.75, -oz - 0.5));
    g.add(mesh(rbox(2.4, 0.32, 0.14, 0.05), archMat, 0, 1.55, -oz - 0.5));
    const inShape = new THREE.Shape();
    inShape.moveTo(-0.12, 0.35);
    inShape.lineTo(0.12, 0.35);
    inShape.lineTo(0.12, -0.05);
    inShape.lineTo(0.28, -0.05);
    inShape.lineTo(0, -0.4);
    inShape.lineTo(-0.28, -0.05);
    inShape.lineTo(-0.12, -0.05);
    for (let k = 0; k < 3; k++) {
      const arr = new THREE.Mesh(new THREE.ShapeGeometry(inShape), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 }));
      arr.rotation.x = -Math.PI / 2;
      arr.position.set(0, 0.012, -oz - 2.4 - k * 3.2);
      g.add(arr);
    }
  } else {
    curb(ox * 2 + 0.16, 0.16, 0, -oz);
  }
  curb(0.16, oz * 2, -ox, 0);
  curb(0.16, oz * 2, ox, 0);
  const gapHalf = 0.9;
  curb(ox - gapHalf, 0.16, -(gapHalf + (ox - gapHalf) / 2), oz);
  curb(ox - gapHalf, 0.16, gapHalf + (ox - gapHalf) / 2, oz);

  // Lot markings.
  const lineMat = new THREE.MeshBasicMaterial({ color: theme.line, transparent: true, opacity: theme.night ? 0.55 : 0.45 });
  const borderMat = new THREE.MeshBasicMaterial({ color: theme.line, transparent: true, opacity: 0.9 });
  for (let i = 0; i <= w; i++) {
    const edge = i === 0 || i === w;
    plane(edge ? 0.08 : 0.04, h + (edge ? 0.08 : 0), edge ? borderMat : lineMat, -w / 2 + i, 0.012, 0);
  }
  for (let j = 0; j <= h; j++) {
    const edge = j === 0 || j === h;
    plane(w + (edge ? 0.08 : 0), edge ? 0.08 : 0.04, edge ? borderMat : lineMat, 0, 0.012, -h / 2 + j);
  }
  // Ring dashes.
  const dashMat = new THREE.MeshBasicMaterial({ color: theme.night ? 0xffd166 : 0xffe08a });
  const dash = (x, z, horiz) => plane(horiz ? 0.32 : 0.06, horiz ? 0.06 : 0.32, dashMat, x, 0.008, z);
  for (let x = -A + 0.4; x <= A - 0.3; x += 0.7) {
    dash(x, -B, true);
    if (Math.abs(x) > 1) dash(x, B, true);
  }
  for (let z = -B + 0.4; z <= B - 0.3; z += 0.7) {
    dash(-A, z, false);
    dash(A, z, false);
  }
  // Exit arrow painted on the exit road.
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(-0.12, -0.35);
  arrowShape.lineTo(0.12, -0.35);
  arrowShape.lineTo(0.12, 0.05);
  arrowShape.lineTo(0.28, 0.05);
  arrowShape.lineTo(0, 0.4);
  arrowShape.lineTo(-0.28, 0.05);
  arrowShape.lineTo(-0.12, 0.05);
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  arrow.rotation.x = -Math.PI / 2;
  arrow.rotation.z = Math.PI;
  arrow.position.set(0, 0.012, B + 2.6);
  g.add(arrow);

  // Exit gate with animated barrier arm.
  const gateZ = B + roadHalf + 0.5;
  const post = mesh(box(0.22, 0.55, 0.22), mat(0xffcf3f), -1.0, 0.28, gateZ);
  g.add(post);
  const booth = new THREE.Group();
  booth.add(mesh(rbox(0.7, 0.75, 0.7, 0.06), mat(theme.night ? 0x8a93b8 : 0xf3efe6), 0, 0.38, 0));
  booth.add(mesh(box(0.72, 0.22, 0.5), mat(0x7fd6ff, { emissive: theme.night ? 0x3fa8ff : 0x000000, emissiveIntensity: 0.8, roughness: 0.1 }), 0, 0.5, 0, false));
  booth.add(mesh(rbox(0.86, 0.1, 0.86, 0.04), mat(0xff5a5f), 0, 0.8, 0));
  booth.position.set(-1.6, 0, gateZ + 0.2);
  g.add(booth);
  const armPivot = new THREE.Group();
  armPivot.position.set(-1.0, 0.5, gateZ);
  for (let i = 0; i < 5; i++) {
    armPivot.add(mesh(box(0.38, 0.07, 0.07), mat(i % 2 ? 0xffffff : 0xff4d4d), 0.2 + i * 0.38, 0, 0));
  }
  g.add(armPivot);

  // Lamps at the corners.
  const lampMat = mat(0x3a3f4b, { roughness: 0.6, metalness: 0.3 });
  const bulbMat = mat(0xfff1c4, { emissive: 0xffe9a8, emissiveIntensity: theme.night ? 2.5 : 0.3 });
  const glowMat = theme.night
    ? new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffd98a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })
    : null;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * (ox + 0.45);
    const z = sz * (oz + 0.45);
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.8, 8), lampMat, x, 0.9, z));
    g.add(mesh(new THREE.SphereGeometry(0.14, 12, 8), bulbMat, x, 1.85, z, false));
    if (theme.night) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), glowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(x - sx * 0.8, 0.02, z - sz * 0.8);
      g.add(glow);
    }
  }

  // Scenery ring.
  const placed = [];
  const tries = 220;
  for (let i = 0; i < tries && placed.length < 46; i++) {
    const ang = R() * Math.PI * 2;
    const rx = ox + 0.9 + R() * 5.5;
    const rz = oz + 0.9 + R() * 5.5;
    let x = Math.cos(ang) * rx * 1.15;
    let z = Math.sin(ang) * rz * 1.15;
    x = Math.max(-ox - 7, Math.min(ox + 7, x));
    z = Math.max(-oz - 7, Math.min(oz + 7, z));
    if (Math.abs(x) < ox + 0.6 && Math.abs(z) < oz + 0.6) continue;
    if (z > oz - 0.5 && Math.abs(x) < 2.4) continue;
    if (entry && z < -oz + 0.5 && Math.abs(x) < 2.4) continue;
    if (theme.water && z < -B - 6) continue;
    if (placed.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 1.1)) continue;
    placed.push([x, z]);
    const t = buildTree(theme, R, 0.8 + R() * 0.6);
    t.position.set(x, 0, z);
    g.add(t);
  }
  // A few bushes / rocks by the road for texture.
  const bushMat = mat(theme.trees[0], { roughness: 0.9, flatShading: true });
  for (let i = 0; i < 18; i++) {
    const side = R() < 0.5 ? -1 : 1;
    const along = (R() * 2 - 1) * (oz + 1);
    const b = mesh(new THREE.IcosahedronGeometry(0.16 + R() * 0.14, 0), bushMat, side * (ox + 0.4 + R() * 0.4), 0.1, along);
    if (Math.abs(along) > oz - 0.4 && Math.abs(b.position.x) < 2.4) continue;
    g.add(b);
  }

  return { group: g, armPivot, A, B, gateZ, ox, oz };
}

let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const grd = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = grd;
  x.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

export function buildHintArrow() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0xffc400, emissiveIntensity: 0.8, roughness: 0.4 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 10), m);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = -0.1;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.32, 14), m);
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = 0.3;
  g.add(shaft, tip);
  return g;
}

export function buildCrane() {
  const g = new THREE.Group();
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), mat(0x2b2b2b));
  cable.position.y = 0.5;
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 8, 16, Math.PI * 1.4), mat(0xffc93c, { metalness: 0.5, roughness: 0.3 }));
  hook.rotation.z = Math.PI * 0.8;
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.18), mat(0xffc93c, { metalness: 0.4, roughness: 0.4 }));
  block.position.y = 0.22;
  g.add(cable, hook, block);
  g.userData.cable = cable;
  return g;
}
