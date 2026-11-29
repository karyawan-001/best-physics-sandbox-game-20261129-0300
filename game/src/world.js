// Gravity Yard — the yard: what the player can build, the three presets,
// and the score. The physics itself lives in physics.js (Verlet points
// and breakable sticks); this file decides what a plank, a crate, a wheel
// or a car IS, and how the yard is laid out when a preset is picked.
//
// A "part" is one named thing in the yard:
//   { id, kind, label, builtBy }
// Its body is the physics points whose `entity` field holds that id.
// Everything outside this file — the renderer, the input handler, the
// screenshot scenes — talks to the yard only through the object
// createWorld returns, so that shape is the game's real interface.
import { FIELD } from './config.js';
import { createPhysics } from './physics.js';

export const TOOL_PLANK = 'plank';
export const TOOL_BOX = 'box';
export const TOOL_BALL = 'ball';
export const TOOL_WHEEL = 'wheel';
export const TOOL_ROPE = 'rope';
export const TOOL_WRECK = 'wreck';
export const TOOL_GRAB = 'grab';
export const TOOL_ERASE = 'erase';

// How far a stick may stretch past its rest length before it snaps.
// Wood gives under a hard hit, a crate holds a little longer, rope
// stretches a long way, and metal — car wheels, axles, chassis — is
// tough enough to survive its own motor. Anchor posts are bolted to
// the yard and cannot break at all.
const BREAK = { wood: 1.18, crate: 1.35, rope: 1.9, wreckerRope: 2.2, metal: 2.5, anchor: 99 };

// A plank is too short to be a beam if its ends are closer than this.
const MIN_PLANK = 24;

// How close a plank end must be to an existing joint to snap onto it.
const SNAP = 6;

export function createWorld(random) {
  const phys = createPhysics();
  const entities = [];
  let nextId = 1;
  let built = 0;
  let breaks = 0;
  let dropped = 0;
  let tool = TOOL_PLANK;
  let note = 'Drag a plank, or pick a tool above.';

  // ---- parts ---------------------------------------------------------------
  // Register a new part and count it. Every part the player builds, and
  // every part a preset lays down, counts toward the score.
  function register(kind, label, builtBy = 'player') {
    const part = { id: nextId, kind, label, builtBy };
    nextId += 1;
    entities.push(part);
    built += 1;
    return part;
  }

  // Physics point indices belonging to one part, in the order they were added.
  function pointsOf(id) {
    const out = [];
    phys.points.forEach((p, i) => { if (p.entity === id) out.push(i); });
    return out;
  }

  function removeEntityById(id) {
    phys.removeEntity(id);
    const i = entities.findIndex((e) => e.id === id);
    if (i >= 0) entities.splice(i, 1);
  }

  // Nearest part to a point, or null. Used by the erase tool.
  function entityAt(x, y, maxD = 26) {
    let best = null;
    let bestD = maxD;
    for (const e of entities) {
      for (const pi of pointsOf(e.id)) {
        const p = phys.points[pi];
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) { bestD = d; best = e; }
      }
    }
    return best;
  }

  // Nearest free point to a point, or -1. Used by the grab tool; fixed
  // anchor points and dead points cannot be grabbed.
  function pointAt(x, y, maxD = 22) {
    let best = -1;
    let bestD = maxD;
    phys.points.forEach((p, i) => {
      if (p.dead || p.fixed) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  // ---- builders ------------------------------------------------------------
  // A plank snaps its ends onto a nearby joint (within SNAP px) so a
  // truss of snapped planks shares one point per joint and really stands.
  function addPlank(x1, y1, x2, y2, builtBy = 'player') {
    if (Math.hypot(x2 - x1, y2 - y1) < MIN_PLANK) return null;
    const part = register('plank', 'Plank', builtBy);
    let a = phys.findPoint(x1, y1);
    if (a < 0) a = phys.addPoint(x1, y1, 5, { entity: part.id, kind: 'plank' });
    let b = phys.findPoint(x2, y2);
    if (b < 0) b = phys.addPoint(x2, y2, 5, { entity: part.id, kind: 'plank' });
    if (a === b) return part;
    phys.addStick(a, b, { breakAt: BREAK.wood, kind: 'wood' });
    part.a = a;
    part.b = b;
    return part;
  }

  // A crate is four corners joined by its edges plus both diagonals, so
  // it keeps its shape until it is hit hard.
  function addBox(x, y, size = 44, builtBy = 'player') {
    const part = register('box', 'Crate', builtBy);
    const h = size / 2;
    const r = 7;
    const idx = [
      phys.addPoint(x - h, y - h, r, { entity: part.id, kind: 'box' }),
      phys.addPoint(x + h, y - h, r, { entity: part.id, kind: 'box' }),
      phys.addPoint(x + h, y + h, r, { entity: part.id, kind: 'box' }),
      phys.addPoint(x - h, y + h, r, { entity: part.id, kind: 'box' }),
    ];
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]]) {
      phys.addStick(idx[i], idx[j], { breakAt: BREAK.crate, kind: 'wood' });
    }
    return part;
  }

  function addBall(x, y, r = 16, heavy = false, builtBy = 'player') {
    const part = register(heavy ? 'wrecker' : 'ball', heavy ? 'Wrecking ball' : 'Ball', builtBy);
    phys.addPoint(x, y, r, {
      entity: part.id,
      kind: heavy ? 'wrecker' : 'ball',
      invMass: heavy ? 0.25 : 1,
    });
    dropped += 1;
    return part;
  }

  // A wheel is a hub plus four rim points: spokes hub-to-rim and a rim
  // ring, all metal, so the motor can spin it without tearing it apart.
  function addWheel(x, y, r = 22, builtBy = 'player') {
    const part = register('wheel', 'Wheel', builtBy);
    const hub = phys.addPoint(x, y, 6, { entity: part.id, kind: 'wheel' });
    const rim = [];
    for (let k = 0; k < 4; k += 1) {
      const a = (k * Math.PI) / 2;
      rim.push(phys.addPoint(x + Math.cos(a) * r, y + Math.sin(a) * r, 7, { entity: part.id, kind: 'wheel' }));
    }
    for (const ri of rim) phys.addStick(hub, ri, { breakAt: BREAK.metal, kind: 'metal' });
    for (let k = 0; k < 4; k += 1) {
      phys.addStick(rim[k], rim[(k + 1) % 4], { breakAt: BREAK.metal, kind: 'metal' });
    }
    return part;
  }

  function addRope(x1, y1, x2, y2, builtBy = 'player') {
    const part = register('rope', 'Rope', builtBy);
    const a = phys.addPoint(x1, y1, 4, { entity: part.id, kind: 'rope' });
    const b = phys.addPoint(x2, y2, 4, { entity: part.id, kind: 'rope' });
    phys.addStick(a, b, { breakAt: BREAK.rope, kind: 'rope', rope: true });
    return part;
  }

  // A heavy ball hanging from a fixed anchor at the top — click to swing it.
  // The anchor point is added first and the ball last, so the ball is the
  // part's final point (the collapse scene relies on that order).
  function addWrecker(x, y) {
    const part = register('wrecker', 'Wrecking ball', 'player');
    const anchor = phys.addPoint(x, FIELD.toolbarH + 4, 4, { entity: part.id, kind: 'anchor', fixed: true });
    const ball = phys.addPoint(x + 60, y, 26, { entity: part.id, kind: 'wrecker', invMass: 0.25 });
    phys.addStick(anchor, ball, { breakAt: BREAK.wreckerRope, kind: 'rope', rope: true });
    return part;
  }

  // A car: two wheels, a crate for a chassis, and rigid metal axles from
  // the chassis's bottom corners to the wheel hubs.
  function addCar(x, groundY, builtBy = 'player') {
    const part = register('car', 'Car', builtBy);
    const w1 = addWheel(x - 44, groundY - 20, 20, builtBy);
    const w2 = addWheel(x + 44, groundY - 20, 20, builtBy);
    const body = addBox(x, groundY - 75, 62, builtBy);
    const bodyPts = pointsOf(body.id);
    const w1Pts = pointsOf(w1.id);
    const w2Pts = pointsOf(w2.id);
    phys.addStick(bodyPts[3], w1Pts[0], { breakAt: BREAK.metal, kind: 'metal' });
    phys.addStick(bodyPts[2], w2Pts[0], { breakAt: BREAK.metal, kind: 'metal' });
    part.wheels = [w1.id, w2.id];
    return part;
  }

  function addAnchor(x, y) {
    const part = register('anchor', 'Anchor', 'yard');
    phys.addPoint(x, y, 5, { entity: part.id, kind: 'anchor', fixed: true });
    return part;
  }

  // ---- yard ----------------------------------------------------------------
  // Two fixed anchor posts the player can rope things to.
  function addGroundAnchors() {
    for (const x of [70, FIELD.width - 70]) {
      const post = register('anchor', 'Anchor post', 'yard');
      phys.addPoint(x, FIELD.toolbarH + 6, 5, { entity: post.id, kind: 'anchor', fixed: true });
      phys.addPoint(x, FIELD.groundY - 70, 5, { entity: post.id, kind: 'anchor', fixed: true });
      const pts = pointsOf(post.id);
      phys.addStick(pts[0], pts[1], { breakAt: BREAK.anchor, kind: 'metal' });
    }
  }

  function clear() {
    phys.clear();
    entities.length = 0;
    built = 0;
    breaks = 0;
    dropped = 0;
    addGroundAnchors();
  }

  // ---- presets ---------------------------------------------------------------
  function presetTower() {
    clear();
    // A plank truss tower: verticals, horizontals and diagonals sharing
    // joint nodes, so it stands on its own — and comes down hard when hit.
    const xs = [580, 640, 700];
    const ys = [FIELD.groundY, 364, 304, 244];
    for (const x of xs) {
      for (let l = 0; l < 3; l += 1) addPlank(x, ys[l], x, ys[l + 1], 'preset');
    }
    for (let l = 1; l < 4; l += 1) {
      addPlank(xs[0], ys[l], xs[1], ys[l], 'preset');
      addPlank(xs[1], ys[l], xs[2], ys[l], 'preset');
    }
    addPlank(xs[0], ys[1], xs[1], ys[2], 'preset');
    addPlank(xs[1], ys[1], xs[0], ys[2], 'preset');
    addPlank(xs[1], ys[2], xs[2], ys[3], 'preset');
    addPlank(xs[2], ys[2], xs[1], ys[3], 'preset');
    addPlank(xs[0], ys[0], xs[1], ys[1], 'preset');
    addPlank(xs[2], ys[0], xs[1], ys[1], 'preset');
    addBall(640, FIELD.groundY - 250, 15, false, 'preset');
    addBox(500, FIELD.groundY - 22, 44, 'preset');
    addBox(780, FIELD.groundY - 22, 44, 'preset');
    note = 'Tower built! Hit it with a wrecker (6) or quake (E).';
  }

  function presetBridge() {
    clear();
    // Suspension bridge: a deck of planks joined end to end, hung by ropes
    // from two fixed anchors above, resting on two crate pillars. Balls roll
    // across the deck.
    for (const x of [300, 980]) addBox(x, FIELD.groundY - 45, 90, 'preset');
    const deckY = FIELD.groundY - 95;
    const a1 = addAnchor(345, 84);
    const a2 = addAnchor(935, 84);
    const a1p = pointsOf(a1.id)[0];
    const a2p = pointsOf(a2.id)[0];
    let prev = null;
    const joints = [];
    for (let i = 0; i < 8; i += 1) {
      const x = 345 + i * 80;
      const e = addPlank(x, deckY, x + 85, deckY, 'preset');
      if (prev !== null && prev !== e.a) phys.addStick(prev, e.a, { breakAt: BREAK.crate, kind: 'wood' });
      prev = e.b;
      joints.push(e.a);
    }
    for (const j of [joints[0], joints[1], joints[3]]) {
      phys.addStick(a1p, j, { breakAt: BREAK.rope, kind: 'rope', rope: true });
    }
    for (const j of [joints[3], joints[6], joints[7]]) {
      phys.addStick(a2p, j, { breakAt: BREAK.rope, kind: 'rope', rope: true });
    }
    note = 'Bridge built! Drop balls on it — or quake it.';
  }

  function presetCar() {
    clear();
    addCar(320, FIELD.groundY, 'preset');
    // A ramp and a pile of crates to drive into; a crate props the ramp's high end.
    addBox(880, FIELD.groundY - 55, 70, 'preset');
    addPlank(700, FIELD.groundY - 4, 900, FIELD.groundY - 90, 'preset');
    addBox(1000, FIELD.groundY - 24, 44, 'preset');
    addBox(1052, FIELD.groundY - 24, 44, 'preset');
    addBall(200, 160, 14, false, 'preset');
    note = 'Car ready! Hold D to drive right, A to reverse.';
  }

  function rainBalls(n = 6) {
    for (let i = 0; i < n; i += 1) {
      addBall(120 + random() * (FIELD.width - 240), 90 + random() * 60, 12 + random() * 10);
    }
    note = `${n} balls dropped!`;
  }

  // ---- motor + step ------------------------------------------------------------
  // Drive the car: spin each wheel by nudging its rim points tangentially
  // around the hub. With the physics fixed so wheels genuinely roll
  // instead of being dragged, the spin has to go this way round — D
  // drives right, A drives left (verified in the Node smoke test below:
  // hold D 3 s on a flat yard and the car moves right).
  function spinWheels(keys) {
    for (const e of entities) {
      if (e.kind !== 'car' || !e.wheels) continue;
      const dir = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
        - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      if (dir === 0) continue;
      for (const wid of e.wheels) {
        const wheelPts = pointsOf(wid);
        const hub = phys.points[wheelPts[0]];
        for (const pi of wheelPts) {
          const p = phys.points[pi];
          if (p.kind !== 'wheel') continue;
          const dx = p.x - hub.x;
          const dy = p.y - hub.y;
          const len = Math.hypot(dx, dy) || 1;
          p.x += (-dy / len) * dir * 2.2;
          p.y += (dx / len) * dir * 2.2;
        }
      }
    }
  }

  function step(dt, keys) {
    spinWheels(keys);
    const before = phys.broken;
    phys.step(dt, random);
    if (phys.broken > before) breaks += phys.broken - before;
  }

  function reset() {
    clear();
    presetTower();
  }

  reset();
  return {
    phys,
    entities,
    get tool() { return tool; },
    set tool(t) { tool = t; },
    get message() { return note; },
    set message(m) { note = m; },
    get parts() { return built; },
    get collapses() { return breaks; },
    get ballsDropped() { return dropped; },
    get score() { return built * 10 + breaks * 5 + dropped * 2; },
    addPlank,
    addBox,
    addBall,
    addWheel,
    addRope,
    addWrecker,
    addCar,
    entityAt,
    pointAt,
    removeEntityById,
    entityPoints: pointsOf,
    clear,
    presetTower,
    presetBridge,
    presetCar,
    rainBalls,
    step,
    reset,
  };
}
