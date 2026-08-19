import * as THREE from 'three';

/* ============================================================
   Magnetic Asteroid Shepherd — 3D neon circuit racing
   Visuals match the design mockup: cyan/magenta rails,
   shepherd ship with purple engines, parasitic boost HUD.
   ============================================================ */

const TAU = Math.PI * 2;
const LAPS = 3;
const FIELD = 8;
const LANE_LIM = 6.4;
const CRUISE = 59;
const BOOST = 102;
const BRAKE = 18;

const COL = {
  cyan: 0x5ce8ff,
  cyanHot: 0x9af6ff,
  magenta: 0xd946ef,
  pink: 0xe879f9,
  gold: 0xf5c542,
  navy: 0x061428,
};
const START_PACK = [0.18, 0.22, 0.25, 0.12, 0.15, 0.08, 0.20, 0.05];

const keys = Object.create(null);
const mouse = { x: 0, y: 0, down: false, nx: 0, ny: 0 };

let renderer, scene, camera, clock;
let curve, curveLen = 1;
let playerGroup, playerSprite;
let skyTex, tex = {};
let audioCtx = null;
let radarCtx, radarCanvas;
let fpsAvg = 60;
let engineGain = null, magnetGain = null, engineOsc = null;

const racers = [];
const rocks = [];
const parasites = [];
const tethers = [];
const sparks = [];
const streaks = [];
const herd = [];

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const tmp4 = new THREE.Vector3();
const fA = { p: new THREE.Vector3(), tan: new THREE.Vector3(), nrm: new THREE.Vector3(), bin: new THREE.Vector3() };
const fB = { p: new THREE.Vector3(), tan: new THREE.Vector3(), nrm: new THREE.Vector3(), bin: new THREE.Vector3() };

const state = {
  mode: 'menu',
  t: 0,
  raceT: 0,
  countdown: 0,
  score: 0,
  mult: 1,
  shield: 100,
  flux: 72,
  corr: 0,
  parasite: 0,
  speedKmh: 0,
  lap: 1,
  place: 1,
  herded: 0,
  toast: '',
  toastT: 0,
  overheat: 0,
  invuln: 0,
  finished: false,
  victory: false,
  hitFlash: 0,
  magnet: false,
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
function $(id) { return document.getElementById(id); }
function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }
function pad2(n) { return String(Math.floor(n)).padStart(2, '0'); }
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function wrap01(t) { t %= 1; if (t < 0) t += 1; return t; }

function loadTex(url) {
  return new Promise((resolve) => {
    const l = new THREE.TextureLoader();
    l.load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      resolve(t);
    }, undefined, () => resolve(null));
  });
}

function glowCanvas(hex, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, hex);
  grd.addColorStop(0.35, hex + 'aa');
  grd.addColorStop(1, hex + '00');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function spriteMat(map, opts = {}) {
  return new THREE.SpriteMaterial({
    map,
    transparent: true,
    depthWrite: opts.depthWrite ?? false,
    blending: opts.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    color: opts.color ?? 0xffffff,
    opacity: opts.opacity ?? 1,
    alphaTest: opts.alphaTest ?? 0.04,
  });
}

function makeSprite(map, w, h, opts) {
  const s = new THREE.Sprite(spriteMat(map, opts || {}));
  s.scale.set(w, h, 1);
  return s;
}

function aspectOf(map) {
  const im = map && map.image;
  return im && im.width && im.height ? im.width / im.height : 1;
}

/* ---------------- audio ---------------- */
function ensureAudio() {
  if (audioCtx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audioCtx = new AC();
  const master = audioCtx.createGain();
  master.gain.value = 0.22;
  master.connect(audioCtx.destination);

  engineOsc = audioCtx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 48;
  const engFilt = audioCtx.createBiquadFilter();
  engFilt.type = 'lowpass';
  engFilt.frequency.value = 420;
  engineGain = audioCtx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engFilt);
  engFilt.connect(engineGain);
  engineGain.connect(master);
  engineOsc.start();

  const magOsc = audioCtx.createOscillator();
  magOsc.type = 'sine';
  magOsc.frequency.value = 220;
  magnetGain = audioCtx.createGain();
  magnetGain.gain.value = 0;
  magOsc.connect(magnetGain);
  magnetGain.connect(master);
  magOsc.start();
}

function sfx(freq, dur, type = 'square', vol = 0.05, slide = 0) {
  if (!audioCtx) return;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.value = vol;
  o.connect(g); g.connect(audioCtx.destination);
  o.start();
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, audioCtx.currentTime + dur);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
  o.stop(audioCtx.currentTime + dur + 0.03);
}

/* ---------------- track ---------------- */
function buildCurve() {
  const pts = [];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const r = 210 + Math.sin(i * 1.37) * 62 + Math.cos(i * 0.71) * 38;
    const y = Math.sin(i * 0.92) * 36 + Math.cos(i * 1.55) * 22 + Math.sin(i * 2.1) * 10;
    pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r * 0.92));
  }
  curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.18);
  curveLen = curve.getLength();
}

function frameAt(t, out) {
  t = wrap01(t);
  curve.getPointAt(t, out.p);
  curve.getTangentAt(t, out.tan).normalize();
  tmp.set(0, 1, 0);
  out.bin.crossVectors(out.tan, tmp);
  if (out.bin.lengthSq() < 1e-6) out.bin.crossVectors(out.tan, tmp2.set(1, 0, 0));
  out.bin.normalize();
  out.nrm.crossVectors(out.bin, out.tan).normalize();
  return out;
}

function placeOnTrack(t, lane, yOff, target) {
  frameAt(t, fA);
  target.copy(fA.p);
  target.addScaledVector(fA.bin, lane);
  target.addScaledVector(fA.nrm, yOff);
  return fA;
}

function makeRibbon(width, segs, color, opacity) {
  const half = width / 2;
  const pos = new Float32Array((segs + 1) * 2 * 3);
  const nrm = new Float32Array((segs + 1) * 2 * 3);
  const uv = new Float32Array((segs + 1) * 2 * 2);
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    frameAt(t, fA);
    const a = i * 2;
    pos[a * 3] = fA.p.x - fA.bin.x * half;
    pos[a * 3 + 1] = fA.p.y - fA.bin.y * half;
    pos[a * 3 + 2] = fA.p.z - fA.bin.z * half;
    pos[(a + 1) * 3] = fA.p.x + fA.bin.x * half;
    pos[(a + 1) * 3 + 1] = fA.p.y + fA.bin.y * half;
    pos[(a + 1) * 3 + 2] = fA.p.z + fA.bin.z * half;
    for (let k = 0; k < 2; k++) {
      nrm[(a + k) * 3] = fA.nrm.x;
      nrm[(a + k) * 3 + 1] = fA.nrm.y;
      nrm[(a + k) * 3 + 2] = fA.nrm.z;
    }
    uv[a * 2] = 0; uv[a * 2 + 1] = t * 48;
    uv[(a + 1) * 2] = 1; uv[(a + 1) * 2 + 1] = t * 48;
    if (i < segs) {
      const n = i * 2;
      idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(geo, mat);
}

function offsetCurve(side, up) {
  const pts = [];
  const N = 220;
  for (let i = 0; i < N; i++) {
    frameAt(i / N, fA);
    pts.push(fA.p.clone()
      .addScaledVector(fA.bin, side)
      .addScaledVector(fA.nrm, up));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

function neonTube(path, radius, color, ei) {
  const geo = new THREE.TubeGeometry(path, 220, radius, 5, true);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: clamp(0.55 + ei * 0.2, 0.65, 1),
  });
  const mesh = new THREE.Mesh(geo, mat);
  const glow = new THREE.Mesh(
    new THREE.TubeGeometry(path, 110, radius * 2.4, 4, true),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  const g = new THREE.Group();
  g.add(mesh); g.add(glow);
  return g;
}

function buildTrackVisuals() {
  const root = new THREE.Group();
  root.name = 'track';

  root.add(makeRibbon(14.5, 280, 0x0a3060, 0.22));
  root.add(makeRibbon(9.5, 280, 0x124888, 0.16));

  const rails = [
    [-7.1, 0.05, 0x5ce8ff, 0.28, 1.6],
    [-6.45, 0.02, 0xe879f9, 0.18, 1.35],
    [6.45, 0.02, 0xe879f9, 0.18, 1.35],
    [7.1, 0.05, 0x5ce8ff, 0.28, 1.6],
    [-3.2, -0.04, 0x3ad6ff, 0.12, 1.1],
    [3.2, -0.04, 0xd946ef, 0.12, 1.1],
    [0.0, -0.12, 0x67e8f9, 0.07, 0.7],
  ];
  for (const [side, up, col, rad, ei] of rails) {
    root.add(neonTube(offsetCurve(side, up), rad, col, ei));
  }

  // extra outer accent rails like the mockup's stacked neon
  root.add(neonTube(offsetCurve(-8.6, 0.4), 0.09, 0x9af6ff, 1.1));
  root.add(neonTube(offsetCurve(8.6, 0.4), 0.09, 0xf0abfc, 1.1));

  scene.add(root);
}

function buildPlanets() {
  const ice = new THREE.MeshStandardMaterial({
    color: 0x7ec8e8,
    emissive: 0x1a3a58,
    emissiveIntensity: 0.35,
    roughness: 0.55,
    metalness: 0.12,
  });
  const p1 = new THREE.Mesh(new THREE.SphereGeometry(48, 32, 24), ice);
  p1.position.set(-220, 140, -280);
  scene.add(p1);
  const ringM = new THREE.MeshBasicMaterial({
    color: 0xc8e8ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
  });
  const ring1 = new THREE.Mesh(new THREE.RingGeometry(62, 92, 64), ringM);
  ring1.position.copy(p1.position);
  ring1.rotation.x = 1.15;
  ring1.rotation.y = 0.4;
  scene.add(ring1);

  const p2 = new THREE.Mesh(new THREE.SphereGeometry(28, 28, 20), ice.clone());
  p2.material.color.setHex(0x8ab4d8);
  p2.position.set(260, 110, -240);
  scene.add(p2);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(36, 52, 48), ringM.clone());
  ring2.position.copy(p2.position);
  ring2.rotation.x = 1.05;
  ring2.rotation.y = -0.35;
  scene.add(ring2);
}

function buildStarfield() {
  const n = 900;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = rand(180, 520);
    const a = rand(0, TAU);
    const y = rand(-160, 220);
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(a) * r;
    const c = Math.random() < 0.18 ? [0.9, 0.55, 1] : Math.random() < 0.3 ? [0.5, 0.9, 1] : [1, 1, 1];
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({
    size: 1.6, vertexColors: true, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  scene.add(new THREE.Points(g, m));
}

/* ---------------- entities ---------------- */
function racerBlueprint(i) {
  const names = ['SHEPHERD', 'GILDED', 'EMBER', 'AQUA', 'ORBIT', 'VIOLET', 'PULSE', 'DRIFT'];
  const maps = [
    tex.player, tex.gold, tex.orange, tex.teal, tex.orb, tex.orb, tex.teal, tex.gold,
  ];
  const isPlayer = i === 0;
  const map = maps[i] || tex.player;
  const asp = aspectOf(map);
  const h = isPlayer ? 6.4 : rand(2.0, 2.7);
  const spr = makeSprite(map, h * asp, h, { depthWrite: !isPlayer, alphaTest: 0.08 });
  const g = new THREE.Group();
  g.add(spr);
  if (isPlayer && tex.glowM) {
    const glow = makeSprite(tex.glowM, 4.2, 4.2, { add: true, opacity: 0.85, alphaTest: 0 });
    glow.position.y = -1.1;
    g.add(glow);
  }
  scene.add(g);
  const t0 = START_PACK[i] ?? 0.1;
  return {
    id: i,
    name: names[i],
    group: g,
    sprite: spr,
    t: t0,
    lap: 1,
    lane: isPlayer ? 0 : rand(-4.2, 4.2),
    laneT: isPlayer ? 0 : rand(-4.2, 4.2),
    speed: isPlayer ? 0 : rand(44, 58),
    cruise: isPlayer ? CRUISE : rand(46, 62),
    ai: !isPlayer,
    finished: false,
    corr: 0,
    parasite: 0,
    roll: 0,
    dist: t0,
  };
}

function spawnRocks() {
  const maps = [tex.rock, tex.rock2, tex.magRock].filter(Boolean);
  if (!maps.length) return;
  for (let i = 0; i < 70; i++) {
    const mag = i % 9 === 0;
    const map = mag && tex.magRock ? tex.magRock : pick(maps);
    const asp = aspectOf(map);
    const s = mag ? rand(2.4, 3.6) : rand(1.1, 3.2);
    const spr = makeSprite(map, s * asp, s, { alphaTest: 0.1 });
    const t = Math.random();
    const side = (Math.random() < 0.5 ? -1 : 1) * rand(9, 28);
    const y = rand(-4, 8);
    placeOnTrack(t, side, y, tmp);
    spr.position.copy(tmp);
    scene.add(spr);
    rocks.push({
      sprite: spr, t, lane: side, y, s,
      mag, captured: false, vx: 0, vy: 0, vz: 0,
      world: spr.position, spin: rand(-1, 1),
    });
  }
}

function spawnParasites() {
  if (!tex.parasite) return;
  for (let i = 0; i < 12; i++) {
    const asp = aspectOf(tex.parasite);
    const s = 1.55;
    const spr = makeSprite(tex.parasite, s * asp, s, { alphaTest: 0.08 });
    const t = wrap01(0.08 + i * 0.08 + rand(-0.02, 0.02));
    const lane = rand(-4.6, 4.6);
    placeOnTrack(t, lane, 1.2, tmp);
    spr.position.copy(tmp);
    scene.add(spr);
    parasites.push({ sprite: spr, t, lane, taken: false, pulse: rand(0, TAU) });
  }
}

function spawnSpark(pos, vel, life, color, size) {
  const map = color === 'm' ? tex.glowM : tex.glowC;
  if (!map) return;
  const s = makeSprite(map, size, size, { add: true, opacity: 0.95, alphaTest: 0 });
  s.position.copy(pos);
  scene.add(s);
  sparks.push({ s, vx: vel.x, vy: vel.y, vz: vel.z, life, max: life, size });
}

/* ---------------- race flow ---------------- */
function resetRace() {
  state.mode = 'play';
  state.t = 0;
  state.raceT = 0;
  state.countdown = 3.15;
  state.score = 0;
  state.mult = 1;
  state.shield = 100;
  state.flux = 78;
  state.corr = 0;
  state.parasite = 0;
  state.speedKmh = 0;
  state.lap = 1;
  state.place = 1;
  state.herded = 0;
  state.overheat = 0;
  state.invuln = 0;
  state.finished = false;
  state.victory = false;
  state.hitFlash = 0;
  state.magnet = false;
  state.toast = 'MAG LOCK';
  state.toastT = 1.2;

  for (const r of herd) {
    r.captured = false;
  }
  herd.length = 0;
  for (const rk of rocks) {
    rk.captured = false;
    rk.vx = rk.vy = rk.vz = 0;
    placeOnTrack(rk.t, rk.lane, rk.y, rk.sprite.position);
  }
  for (const p of parasites) {
    p.taken = false;
    p.sprite.visible = true;
  }
  racers.forEach((r, i) => {
    r.t = START_PACK[i] ?? 0.1;
    r.lap = 1;
    r.lane = i === 0 ? 0 : rand(-3.8, 3.8);
    r.laneT = r.lane;
    r.speed = i === 0 ? 0 : r.cruise * 0.4;
    r.finished = false;
    r.corr = 0;
    r.parasite = 0;
    r.dist = r.t;
  });
  $('hud').classList.remove('hidden');
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
}

function finishRace() {
  if (state.finished) return;
  state.finished = true;
  state.mode = 'results';
  state.victory = state.place <= 3;
  $('hud').classList.add('hidden');
  $('results').classList.remove('hidden');
  $('res-head').textContent = state.place === 1 ? 'POLE FINISH' : state.place <= 3 ? 'PODIUM' : 'CIRCUIT CLOSED';
  $('res-sub').textContent = `POSITION ${ordinal(state.place)}  ·  LAP ${LAPS}`;
  $('res-pos').textContent = ordinal(state.place);
  $('res-time').textContent = formatTime(state.raceT);
  $('res-score').textContent = fmt(state.score);
  $('res-herd').textContent = String(state.herded);
  sfx(state.place === 1 ? 880 : 420, 0.25, 'triangle', 0.06, state.place === 1 ? 200 : -80);
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  const cs = Math.floor((s % 1) * 100);
  return `${pad2(m)}:${pad2(s)}.${pad2(cs)}`;
}

function toast(msg, dur = 1.4) {
  state.toast = msg;
  state.toastT = dur;
}

/* ---------------- magnet / parasites ---------------- */
function magnetOn() {
  return state.magnet && state.flux > 1 && state.countdown <= 0 && !state.finished;
}

function updateMagnet(dt) {
  const p = racers[0];
  if (!p) return;
  if (magnetOn()) {
    state.flux = Math.max(0, state.flux - 12 * dt);
    placeOnTrack(p.t, p.lane, 0.8, tmp);
    for (const rk of rocks) {
      if (rk.captured) continue;
      const d = rk.sprite.position.distanceTo(tmp);
      const range = rk.mag ? 26 : 16;
      if (d < range) {
        const pull = (rk.mag ? 28 : 16) * dt * (1 - d / range);
        rk.sprite.position.lerp(tmp, clamp(pull * 0.08, 0, 0.25));
        if (d < 4.2) {
          rk.captured = true;
          herd.push(rk);
          state.herded += 1;
          state.score += rk.mag ? 2400 : 850;
          if (rk.mag) {
            state.flux = Math.min(100, state.flux + 22);
            toast('MAGNETIC CORE SHEPHERDED', 1.1);
            sfx(740, 0.12, 'sine', 0.05, 180);
          } else {
            sfx(420, 0.08, 'triangle', 0.04, 80);
          }
        }
      }
    }
  }
  // orbit captured herd around the ship
  for (let i = herd.length - 1; i >= 0; i--) {
    const rk = herd[i];
    const ang = state.t * 1.6 + i * 0.9;
    const rad = 3.4 + (i % 3) * 0.7;
    placeOnTrack(p.t, p.lane, 0.9, tmp);
    frameAt(p.t, fA);
    tmp.addScaledVector(fA.bin, Math.cos(ang) * rad);
    tmp.addScaledVector(fA.nrm, 1.2 + Math.sin(ang * 1.7) * 0.8);
    tmp.addScaledVector(fA.tan, -1.2 - (i % 4) * 0.4);
    rk.sprite.position.lerp(tmp, 1 - Math.pow(0.001, dt));
    if (!magnetOn() && Math.random() < dt * 0.15) {
      // fling forward
      rk.captured = false;
      herd.splice(i, 1);
      rk.sprite.position.addScaledVector(fA.tan, 4);
    }
  }
  if (herd.length > 10) {
    const extra = herd.pop();
    extra.captured = false;
  }
}

function tryPickupParasite() {
  const p = racers[0];
  placeOnTrack(p.t, p.lane, 1.0, tmp);
  for (const orb of parasites) {
    if (orb.taken) continue;
    placeOnTrack(orb.t, orb.lane, 1.2, tmp2);
    if (tmp.distanceTo(tmp2) < 3.6) {
      orb.taken = true;
      orb.sprite.visible = false;
      state.parasite = Math.min(3, state.parasite + 1);
      state.corr = Math.min(100, state.corr + 22);
      state.mult = Math.min(9.9, state.mult + 0.8);
      state.score += 3500;
      toast('PARASITIC CORE ATTACHED', 1.2);
      sfx(180, 0.18, 'sawtooth', 0.05, 320);
      sfx(640, 0.1, 'square', 0.03, 40);
    }
  }
}

function dumpParasite() {
  if (state.mode !== 'play' || state.parasite <= 0) return;
  state.parasite -= 1;
  state.corr = Math.max(0, state.corr - 18);
  state.mult = Math.max(1, state.mult - 0.5);
  toast('PARASITE EJECTED', 0.9);
  sfx(140, 0.16, 'sawtooth', 0.05, -80);
}

function applyOverheat(dt) {
  if (state.corr >= 65) {
    $('boost-warn').classList.remove('hidden');
  } else {
    $('boost-warn').classList.add('hidden');
  }
  if (state.corr >= 100) {
    state.overheat = 1.8;
    state.corr = 55;
    state.parasite = 0;
    state.mult = Math.max(1, state.mult * 0.5);
    state.shield = Math.max(0, state.shield - 18);
    state.hitFlash = 0.35;
    toast('OVERHEAT — CORE BREACH', 1.6);
    sfx(90, 0.4, 'sawtooth', 0.07, -40);
  }
  if (state.overheat > 0) state.overheat -= dt;
  if (state.parasite > 0) {
    state.corr = Math.min(100, state.corr + state.parasite * 4.5 * dt);
  } else {
    state.corr = Math.max(0, state.corr - 6 * dt);
  }
  if (state.mult > 1 && state.parasite <= 0) {
    state.mult = Math.max(1, state.mult - 0.12 * dt);
  }
}

function rockHits(dt) {
  const p = racers[0];
  placeOnTrack(p.t, p.lane, 0.8, tmp);
  if (state.invuln > 0) { state.invuln -= dt; return; }
  for (const rk of rocks) {
    if (rk.captured) continue;
    const d = rk.sprite.position.distanceTo(tmp);
    if (d < 2.2 + rk.s * 0.15) {
      const along = Math.abs(wrap01(rk.t - p.t + 0.5) - 0.5);
      if (along > 0.04 && d > 5) continue;
      state.shield = Math.max(0, state.shield - (rk.mag ? 6 : 11));
      state.invuln = 0.7;
      state.hitFlash = 0.28;
      p.speed *= 0.72;
      toast('SHIELD IMPACT', 0.7);
      sfx(110, 0.12, 'square', 0.05, -60);
      if (state.shield <= 0) {
        state.shield = 0;
        toast('HULL CRITICAL', 1.2);
      }
      break;
    }
  }
}

/* ---------------- AI + player ---------------- */
function updateRacer(r, dt) {
  if (r.finished) return;
  if (r.ai) {
    if (Math.random() < dt * 0.35) r.laneT = clamp(r.laneT + rand(-1.6, 1.6), -LANE_LIM, LANE_LIM);
    r.lane = lerp(r.lane, r.laneT, 1 - Math.pow(0.12, dt));
    let tgt = r.cruise;
    if (r.parasite > 0) tgt += 18;
    // rubber band
    const lead = wrap01(r.t - racers[0].t + 0.5) - 0.5;
    if (lead > 0.12) tgt *= 0.92;
    if (lead < -0.1) tgt *= 1.08;
    r.speed = lerp(r.speed, tgt, 1 - Math.pow(0.25, dt));
    if (Math.random() < dt * 0.04 && r.parasite < 1) {
      r.parasite = 1;
      r.corr = 40;
    }
  } else {
    const left = keys.KeyA || keys.ArrowLeft;
    const right = keys.KeyD || keys.ArrowRight;
    const up = keys.KeyW || keys.ArrowUp;
    const down = keys.KeyS || keys.ArrowDown;
    let steer = 0;
    if (left) steer -= 1;
    if (right) steer += 1;
    steer += mouse.nx * 0.35;
    const steerRate = 11 + r.speed * 0.04;
    r.lane = clamp(r.lane + steer * steerRate * dt, -LANE_LIM, LANE_LIM);
    r.roll = lerp(r.roll, -steer * 0.35, 1 - Math.pow(0.001, dt));

    let tgt = CRUISE;
    if (up) tgt = CRUISE + 16;
    if (state.parasite > 0) tgt += 14 + state.parasite * 10;
    if (state.corr >= 65) tgt += 22;
    if (down) tgt = BRAKE;
    if (state.overheat > 0) tgt *= 0.45;
    if (state.countdown > 0) tgt = 0;
    const acc = (tgt > r.speed) ? 38 : 55;
    r.speed = lerp(r.speed, tgt, 1 - Math.pow(1 - acc / 80, dt));
    r.speed = clamp(r.speed, 0, BOOST + state.parasite * 8);
  }

  const dT = (r.speed * dt) / curveLen;
  const prev = r.t;
  r.t = wrap01(r.t + dT);
  if (r.t < prev - 0.5) {
    r.lap += 1;
    if (state.mode !== 'play') {
      r.lap = 1;
    } else if (!r.ai) {
      state.lap = r.lap;
      if (r.lap > LAPS) {
        r.finished = true;
        finishRace();
      } else {
        toast(`LAP ${r.lap} / ${LAPS}`, 1.1);
        sfx(660, 0.1, 'triangle', 0.05, 120);
      }
    } else if (r.lap > LAPS) {
      r.finished = true;
    }
  }
  r.dist = (r.lap - 1) + r.t;

  const yOff = r.ai ? 0.7 : 0.55;
  const fr = placeOnTrack(r.t, r.lane, yOff, tmp);
  r.group.position.copy(tmp);
  r.group.up.copy(fr.nrm);
  tmp2.copy(tmp).add(fr.tan);
  r.group.lookAt(tmp2);
  r.group.rotateZ(r.roll || 0);
}

function updateCamera(dt) {
  const p = racers[0];
  frameAt(p.t, fA);
  const camDist = 8.2;
  const camH = 3.05;
  tmp.copy(fA.p)
    .addScaledVector(fA.tan, -camDist)
    .addScaledVector(fA.nrm, camH)
    .addScaledVector(fA.bin, p.lane * 0.55);
  tmp2.copy(fA.p)
    .addScaledVector(fA.tan, 28)
    .addScaledVector(fA.nrm, 0.6)
    .addScaledVector(fA.bin, p.lane * 0.35);
  camera.position.lerp(tmp, 1 - Math.pow(0.0008, dt));
  camera.up.lerp(fA.nrm, 1 - Math.pow(0.002, dt));
  camera.lookAt(tmp2);

  // keep player sprite large in the lower-center like the mockup
  playerSprite.center.set(0.5, 0.18);
  playerSprite.renderOrder = 8;
}

function updateFx(dt) {
  const p = racers[0];
  placeOnTrack(p.t, p.lane, 0.2, tmp);
  frameAt(p.t, fA);
  // engine sparks
  if (p.speed > 8 && Math.random() < 0.65) {
    tmp3.copy(tmp)
      .addScaledVector(fA.bin, rand(-1.6, 1.6))
      .addScaledVector(fA.nrm, rand(-0.4, 0.2))
      .addScaledVector(fA.tan, -1.4);
    tmp4.copy(fA.tan).multiplyScalar(-rand(8, 22)).addScaledVector(fA.nrm, -rand(2, 8));
    spawnSpark(tmp3, tmp4, rand(0.18, 0.4), 'm', rand(0.6, 1.4));
  }
  if (magnetOn() && Math.random() < 0.5) {
    tmp3.copy(tmp).addScaledVector(fA.nrm, 0.6);
    tmp4.set(rand(-6, 6), rand(-2, 6), rand(-6, 6));
    spawnSpark(tmp3, tmp4, 0.25, 'c', rand(0.7, 1.6));
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const sp = sparks[i];
    sp.life -= dt;
    sp.s.position.x += sp.vx * dt;
    sp.s.position.y += sp.vy * dt;
    sp.s.position.z += sp.vz * dt;
    const k = sp.life / sp.max;
    sp.s.scale.setScalar(sp.size * k);
    sp.s.material.opacity = k;
    if (sp.life <= 0) {
      scene.remove(sp.s);
      sparks.splice(i, 1);
    }
  }
  // speed streaks
  if (p.speed > 30 && streaks.length < 80) {
    const map = Math.random() < 0.5 ? tex.glowC : tex.glowM;
    if (map) {
      const s = makeSprite(map, rand(0.15, 0.4), rand(3.5, 8), { add: true, opacity: 0.55, alphaTest: 0 });
      placeOnTrack(wrap01(p.t + rand(0.01, 0.08)), rand(-18, 18), rand(-6, 10), s.position);
      scene.add(s);
      streaks.push({ s, life: rand(0.12, 0.28) });
    }
  }
  for (let i = streaks.length - 1; i >= 0; i--) {
    streaks[i].life -= dt;
    streaks[i].s.material.opacity = clamp(streaks[i].life * 3, 0, 0.6);
    if (streaks[i].life <= 0) {
      scene.remove(streaks[i].s);
      streaks.splice(i, 1);
    }
  }
  for (const orb of parasites) {
    if (orb.taken) continue;
    orb.pulse += dt * 3;
    const sc = 1.55 + Math.sin(orb.pulse) * 0.12;
    const asp = aspectOf(tex.parasite);
    orb.sprite.scale.set(sc * asp, sc, 1);
    placeOnTrack(orb.t, orb.lane, 1.2 + Math.sin(orb.pulse * 0.7) * 0.35, orb.sprite.position);
  }
  for (const rk of rocks) {
    rk.sprite.material.rotation += rk.spin * dt * 0.25;
  }

  // cyan tether to nearest magnetic rock when magnet is on
  if (tethers[0]) {
    tethers[0].visible = false;
  }
}

function drawTether() {
  if (!tethers.line) return;
  const p = racers[0];
  if (!magnetOn()) {
    tethers.line.visible = false;
    return;
  }
  placeOnTrack(p.t, p.lane, 0.9, tmp);
  let best = null, bestD = 22;
  for (const rk of rocks) {
    const d = rk.sprite.position.distanceTo(tmp);
    if (d < bestD) { bestD = d; best = rk; }
  }
  if (!best) { tethers.line.visible = false; return; }
  const pos = tethers.line.geometry.attributes.position;
  pos.setXYZ(0, tmp.x, tmp.y, tmp.z);
  pos.setXYZ(1, best.sprite.position.x, best.sprite.position.y, best.sprite.position.z);
  pos.needsUpdate = true;
  tethers.line.visible = true;
}

function makeTether() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0x5ce8ff, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  tethers.line = new THREE.Line(geo, mat);
  tethers.line.visible = false;
  scene.add(tethers.line);
}

function updatePlaces() {
  const ranked = racers.slice().sort((a, b) => b.dist - a.dist);
  ranked.forEach((r, i) => { r.place = i + 1; });
  state.place = racers[0].place;
}

function updateScore(dt) {
  const p = racers[0];
  if (state.countdown > 0 || state.finished) return;
  state.score += p.speed * dt * 4.2 * state.mult;
  if (state.parasite > 0) state.score += 90 * dt * state.mult;
  state.speedKmh = p.speed * 14.2;
  if (!keys.Space && !mouse.down) {
    state.flux = Math.min(100, state.flux + 7 * dt);
  }
}

/* ---------------- HUD ---------------- */
function drawRadar() {
  if (!radarCtx) return;
  const c = radarCtx;
  const W = radarCanvas.width, H = radarCanvas.height;
  const cx = W / 2, cy = H / 2;
  const R = W * 0.42;
  c.clearRect(0, 0, W, H);
  c.save();
  const rr = 22;
  c.beginPath();
  c.moveTo(rr, 6); c.lineTo(W - rr, 6); c.quadraticCurveTo(W - 6, 6, W - 6, rr);
  c.lineTo(W - 6, H - rr); c.quadraticCurveTo(W - 6, H - 6, W - rr, H - 6);
  c.lineTo(rr, H - 6); c.quadraticCurveTo(6, H - 6, 6, H - rr);
  c.lineTo(6, rr); c.quadraticCurveTo(6, 6, rr, 6);
  c.clip();

  c.fillStyle = 'rgba(4, 14, 32, 0.55)';
  c.fillRect(0, 0, W, H);

  c.strokeStyle = 'rgba(92, 232, 255, 0.28)';
  c.lineWidth = 1.2;
  c.beginPath(); c.arc(cx, cy, R * 0.72, 0, TAU); c.stroke();

  // track loop
  c.strokeStyle = 'rgba(92, 232, 255, 0.7)';
  c.lineWidth = 2.2;
  c.beginPath();
  const samples = 64;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    frameAt(t, fA);
    const nx = fA.p.x / 280;
    const nz = fA.p.z / 280;
    const x = cx + nx * R * 0.92;
    const y = cy + nz * R * 0.92;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.stroke();

  const colors = ['#7af0ff', '#f5c542', '#ff8a3a', '#5ce8c8', '#c084fc', '#e879f9', '#67e8f9', '#f0abfc'];
  for (let i = racers.length - 1; i >= 0; i--) {
    const r = racers[i];
    frameAt(r.t, fA);
    const x = cx + (fA.p.x / 280) * R * 0.92;
    const y = cy + (fA.p.z / 280) * R * 0.92;
    if (i === 0) {
      c.fillStyle = '#7af0ff';
      c.beginPath();
      const s = 7;
      c.moveTo(x, y - s);
      c.lineTo(x + s * 0.7, y);
      c.lineTo(x, y + s);
      c.lineTo(x - s * 0.7, y);
      c.closePath();
      c.fill();
    } else {
      c.fillStyle = colors[i % colors.length];
      c.beginPath(); c.arc(x, y, 3.4, 0, TAU); c.fill();
    }
  }
  c.restore();
}

function updateHud() {
  $('hud-lap').textContent = String(Math.min(state.lap, LAPS));
  $('hud-pos').textContent = ordinal(state.place);
  $('hud-time').textContent = formatTime(state.raceT);
  $('hud-score').textContent = `${fmt(state.score)} PTS`;
  $('hud-mult').textContent = `x${state.mult.toFixed(1)}`;
  const sh = Math.round(state.shield);
  $('hud-shield').textContent = `${sh}%`;
  $('bar-shield').style.width = `${sh}%`;
  $('bar-flux').style.width = `${state.flux}%`;
  $('bar-corr').style.width = `${state.corr}%`;
  $('hud-corr-pct').textContent = `${Math.round(state.corr)}%`;
  $('hud-speed').textContent = String(Math.round(state.speedKmh));
  if (state.toastT > 0) {
    $('toast').classList.remove('hidden');
    $('toast').textContent = state.toast;
  } else {
    $('toast').classList.add('hidden');
  }
  if (state.hitFlash > 0) $('hit-flash').classList.add('on');
  else $('hit-flash').classList.remove('on');
  drawRadar();
}

/* ---------------- loop ---------------- */
function tick() {
  const dt = Math.min(0.033, clock.getDelta());
  state.t += dt;
  const p = racers[0];

  if (state.mode === 'play') {
    if (state.countdown > 0) {
      const prev = Math.ceil(state.countdown);
      state.countdown -= dt;
      const cur = Math.ceil(state.countdown);
      if (state.countdown <= 0) {
        toast('GO', 0.7);
        sfx(880, 0.12, 'triangle', 0.06, 40);
      } else if (cur !== prev && cur > 0) {
        toast(String(cur), 0.8);
        sfx(420, 0.08, 'square', 0.05);
      }
    } else if (!state.finished) {
      state.raceT += dt;
    }
    state.magnet = !!(keys.Space || mouse.down);
    for (const r of racers) updateRacer(r, dt);
    updateCamera(dt);
    updateMagnet(dt);
    tryPickupParasite();
    applyOverheat(dt);
    rockHits(dt);
    updatePlaces();
    updateScore(dt);
    updateFx(dt);
    drawTether();
    if (state.toastT > 0) state.toastT -= dt;
    if (state.hitFlash > 0) state.hitFlash -= dt;
    updateHud();

    if (engineGain && audioCtx) {
      engineGain.gain.value = state.mode === 'play' ? clamp(p.speed / 90, 0.02, 0.12) : 0;
      if (engineOsc) engineOsc.frequency.value = 40 + p.speed * 1.4;
      magnetGain.gain.value = magnetOn() ? 0.04 : 0;
    }
  } else {
    // idle camera drift on menu
    state.t += dt;
    const t = wrap01(state.t * 0.015);
    frameAt(t, fA);
    tmp.copy(fA.p).addScaledVector(fA.tan, -14).addScaledVector(fA.nrm, 5);
    camera.position.lerp(tmp, 0.04);
    tmp2.copy(fA.p).addScaledVector(fA.tan, 20);
    camera.lookAt(tmp2);
    for (const r of racers) {
      r.speed = r.cruise * 0.55;
      updateRacer(r, dt * 0.6);
    }
    updateFx(dt * 0.5);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

/* ---------------- boot ---------------- */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

async function boot() {
  const canvas = $('c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05101c, 0.0024);

  camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 900);
  camera.position.set(0, 8, 16);

  clock = new THREE.Clock();

  const packed = await Promise.all([
    loadTex('assets/bg/sky_nebula.png'),
    loadTex('assets/sprites/player_ship.png'),
    loadTex('assets/sprites/rival_gold.png'),
    loadTex('assets/sprites/rival_orange_b.png').then((t) => t || loadTex('assets/sprites/rival_orange.png')),
    loadTex('assets/sprites/rival_teal.png'),
    loadTex('assets/sprites/rival_orb.png'),
    loadTex('assets/sprites/asteroid_dark.png'),
    loadTex('assets/sprites/asteroid_craggy.png'),
    loadTex('assets/sprites/asteroid_magnetic.png'),
    loadTex('assets/sprites/parasite_orb.png'),
  ]);
  skyTex = packed[0];
  tex.player = packed[1];
  tex.gold = packed[2] || packed[1];
  tex.orange = packed[3] || packed[2] || packed[1];
  tex.teal = packed[4] || packed[1];
  tex.orb = packed[5] || packed[9];
  tex.rock = packed[6];
  tex.rock2 = packed[7] || packed[6];
  tex.magRock = packed[8] || packed[6];
  tex.parasite = packed[9];
  tex.glowC = glowCanvas('#5ce8ff');
  tex.glowM = glowCanvas('#e879f9');
  tex.glowW = glowCanvas('#e8fbff');

  if (skyTex) {
    scene.background = skyTex;
    skyTex.colorSpace = THREE.SRGBColorSpace;
  } else {
    scene.background = new THREE.Color(0x061018);
  }

  scene.add(new THREE.AmbientLight(0x6a88b0, 0.55));
  const sun = new THREE.DirectionalLight(0xc8e8ff, 1.1);
  sun.position.set(-40, 60, 20);
  scene.add(sun);
  const fill = new THREE.PointLight(0xd946ef, 18, 80, 2);
  fill.position.set(0, -0.4, -1.2);
  const head = new THREE.PointLight(0x5ce8ff, 12, 60, 2);
  head.position.set(0, 0.4, 2.4);

  buildCurve();
  buildTrackVisuals();
  buildStarfield();
  makeTether();

  for (let i = 0; i < FIELD; i++) racers.push(racerBlueprint(i));
  playerGroup = racers[0].group;
  playerSprite = racers[0].sprite;
  spawnRocks();
  spawnParasites();

  racers[0].group.add(fill);
  racers[0].group.add(head);

  radarCanvas = $('radar');
  radarCtx = radarCanvas.getContext('2d');

  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Space') e.preventDefault();
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) dumpParasite();
    if (e.code === 'Escape' && state.mode === 'play' && !state.finished) {
      state.mode = 'menu';
      $('hud').classList.add('hidden');
      $('menu').classList.remove('hidden');
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('mousedown', () => { mouse.down = true; ensureAudio(); });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    mouse.nx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ny = (e.clientY / window.innerHeight) * 2 - 1;
  });
  window.addEventListener('blur', () => { mouse.down = false; });

  $('btn-play').addEventListener('click', () => {
    ensureAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    resetRace();
  });
  $('btn-again').addEventListener('click', () => {
    ensureAudio();
    resetRace();
  });

  requestAnimationFrame(tick);
}

boot().catch((err) => {
  console.error(err);
  const t = document.createElement('div');
  t.style.cssText = 'position:fixed;inset:20px;color:#9af6ff;font-family:monospace;z-index:9';
  t.textContent = String(err);
  document.body.appendChild(t);
});
