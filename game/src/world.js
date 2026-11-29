// Gravity Yard — the yard itself: the things in it, the three presets, the
// build tools and the score. Everything here is built out of physics points
// and sticks (see physics.js); this file decides what a plank, a crate, a
// wheel or a car *is*, and how the player and the presets put them together.
//
// An entity is a named thing the player built: { id, kind, label, builtBy }.
// Its body is the physics points whose `entity` field holds that id.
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

// How far a stick may stretch before it snaps, by material. Wood breaks,
// metal does not (the car's motor spins its own wheels hard — at 1.5 the
// wheel spokes snapped under their own spin within ~2 s of holding D).
const BREAK = { wood: 1.18, crate: 1.35, rope: 1.9, wreckerRope: 2.2, metal: 2.5, anchor: 99 };

export function createWorld(random) {
  const phys = createPhysics();
  const entities = [];
  let nextId = 1;
  let parts = 0;
  let collapses = 0;
  let ballsDropped = 0;
  let tool = TOOL_PLANK;
  let message = 'Drag a plank, or pick a tool above.';

  // ---- entities ------------------------------------------------------------
  function spawn(kind, label, builtBy = 'player') {
    const e = { id: nextId, kind, label, builtBy };
    nextId += 1;
    entities.push(e);
    parts += 1;
    return e;
  }
  function entityPoints(id) {
    const out = [];
    phys.points.forEach((p, i) => { if (p.entity === id) out.push(i); });
    return out;
  }
  function removeEntityById(id) {
    phys.removeEntity(id);
    const i = entities.findIndex((e) => e.id === id);
    if (i >= 0) entities.splice(i, 1);
  }
  function nearestEntity(x, y, maxD = 26) {
    let best = null;
    let bestD = maxD;
    for (const e of entities) {
      for (const pi of entityPoints(e.id)) {
        const p = phys.points[pi];
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) { bestD = d; best = e; }
      }
    }
    return best;
  }
  function nearestPoint(x, y, maxD = 22) {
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
  // A plank snaps its ends onto a nearby joint (within 6 px) so a truss of
  // snapped planks shares one point per joint and actually stands.
  function addPlank(x1, y1, x2, y2, builtBy = 'player') {
    if (Math.hypot(x2 - x1, y2 - y1) < 24) return null;
    const e = spawn('plank', 'Plank', builtBy);
    let a = phys.findPoint(x1, y1);
    if (a < 0) a = phys.addPoint(x1, y1, 5, { entity: e.id, kind: 'plank' });
    let b = phys.findPoint(x2, y2);
    if (b < 0) b = phys.addPoint(x2, y2, 5, { entity: e.id, kind: 'plank' });
    if (a === b) return e;
    phys.addStick(a, b, { breakAt: BREAK.wood, kind: 'wood' });
    e.a = a;
    e.b = b;
    return e;
  }

  function addBox(x, y, size = 44, builtBy = 'player') {
    const e = spawn('box', 'Crate', builtBy);
    const h = size / 2;
    const r = 7;
    const idx = [
      phys.addPoint(x - h, y - h, r, { entity: e.id, kind: 'box' }),
      phys.addPoint(x + h, y - h, r, { entity: e.id, kind: 'box' }),
      phys.addPoint(x + h, y + h, r, { entity: e.id, kind: 'box' }),
      phys.addPoint(x - h, y + h, r, { entity: e.id, kind: 'box' }),
    ];
    // Edges plus both diagonals: a crate keeps its shape until it is hit hard.
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]]) {
      phys.addStick(idx[i], idx[j], { breakAt: BREAK.crate, kind: 'wood' });
    }
    return e;
  }

  function addBall(x, y, r = 16, heavy = false, builtBy = 'player') {
    const e = spawn(heavy ? 'wrecker' : 'ball', heavy ? 'Wrecking ball' : 'Ball', builtBy);
    phys.addPoint(x, y, r, {
      entity: e.id,
      kind: heavy ? 'wrecker' : 'ball',
      invMass: heavy ? 0.25 : 1,
    });
    ballsDropped += 1;
    return e;
  }

  function addWheel(x, y, r = 22, builtBy = 'player') {
    const e = spawn('wheel', 'Wheel', builtBy);
    const hub = phys.addPoint(x, y, 6, { entity: e.id, kind: 'wheel' });
    const rim = [];
    for (let k = 0; k < 4; k += 1) {
      const a = (k * Math.PI) / 2;
      rim.push(phys.addPoint(x + Math.cos(a) * r, y + Math.sin(a) * r, 7, { entity: e.id, kind: 'wheel' }));
    }
    for (const ri of rim) phys.addStick(hub, ri, { breakAt: BREAK.metal, kind: 'metal' });
    for (let k = 0; k < 4; k += 1) {
      phys.addStick(rim[k], rim[(k + 1) % 4], { breakAt: BREAK.metal, kind: 'metal' });
    }
    return e;
  }

  function addRope(x1, y1, x2, y2, builtBy = 'player') {
    const e = spawn('rope', 'Rope', builtBy);
    const a = phys.addPoint(x1, y1, 4, { entity: e.id, kind: 'rope' });
    const b = phys.addPoint(x2, y2, 4, { entity: e.id, kind: 'rope' });
    phys.addStick(a, b, { breakAt: BREAK.rope, kind: 'rope', rope: true });
    return e;
  }

  function addWrecker(x, y) {
    // A heavy ball hanging from a fixed anchor at the top — click to swing it.
    const e = spawn('wrecker', 'Wrecking ball', 'player');
    const anchor = phys.addPoint(x, FIELD.toolbarH + 4, 4, { entity: e.id, kind: 'anchor', fixed: true });
    const ball = phys.addPoint(x + 60, y, 26, { entity: e.id, kind: 'wrecker', invMass: 0.25 });
    phys.addStick(anchor, ball, { breakAt: BREAK.wreckerRope, kind: 'rope', rope: true });
    return e;
  }

  function addCar(x, groundY, builtBy = 'player') {
    const e = spawn('car', 'Car', builtBy);
    const w1 = addWheel(x - 44, groundY - 20, 20, builtBy);
    const w2 = addWheel(x + 44, groundY - 20, 20, builtBy);
    const body = addBox(x, groundY - 75, 62, builtBy);
    const bodyPts = entityPoints(body.id);
    const w1Pts = entityPoints(w1.id);
    const w2Pts = entityPoints(w2.id);
    // Rigid metal axles from the chassis corners to the wheel hubs.
    phys.addStick(bodyPts[3], w1Pts[0], { breakAt: BREAK.metal, kind: 'metal' });
    phys.addStick(bodyPts[2], w2Pts[0], { breakAt: BREAK.metal, kind: 'metal' });
    e.wheels = [w1.id, w2.id];
    return e;
  }

  function addAnchor(x, y) {
    const e = spawn('anchor', 'Anchor', 'yard');
    phys.addPoint(x, y, 5, { entity: e.id, kind: 'anchor', fixed: true });
    return e;
  }

  // ---- yard management -------------------------------------------------------
  function addGroundAnchors() {
    // Two fixed anchor posts the player can rope things to.
    for (const x of [70, FIELD.width - 70]) {
      const e = spawn('anchor', 'Anchor post', 'yard');
      phys.addPoint(x, FIELD.toolbarH + 6, 5, { entity: e.id, kind: 'anchor', fixed: true });
      phys.addPoint(x, FIELD.groundY - 70, 5, { entity: e.id, kind: 'anchor', fixed: true });
      const pts = entityPoints(e.id);
      phys.addStick(pts[0], pts[1], { breakAt: BREAK.anchor, kind: 'metal' });
    }
  }

  function clear() {
    phys.clear();
    entities.length = 0;
    parts = 0;
    collapses = 0;
    ballsDropped = 0;
    addGroundAnchors();
  }

  // ---- presets ---------------------------------------------------------------
  function presetTower() {
    clear();
    // A plank truss tower: verticals, horizontals and diagonals sharing joint
    // nodes, so it stands on its own — and comes down hard when hit.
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
    message = 'Tower built! Hit it with a wrecker (6) or quake (E).';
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
    const a1p = entityPoints(a1.id)[0];
    const a2p = entityPoints(a2.id)[0];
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
    message = 'Bridge built! Drop balls on it — or quake it.';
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
    message = 'Car ready! Hold D to drive right, A to reverse.';
  }

  function rainBalls(n = 6) {
    for (let i = 0; i < n; i += 1) {
      addBall(120 + random() * (FIELD.width - 240), 90 + random() * 60, 12 + random() * 10);
    }
    message = `${n} balls dropped!`;
  }

  // ---- motor + step ------------------------------------------------------------
  // Drive the car: spin each wheel by nudging its rim points tangentially
  // around the hub. The sign looks backwards — a lone wheel rolls right with
  // the opposite sign, but once the axles tie the hubs to the heavy chassis
  // the rolling inverts, and D drove the whole car LEFT before this flip.
  // Verified in a Node smoke test (flat yard, hold D 3 s): the car moved
  // -530 px before the flip, +right after it. D drives right, A drives left.
  function driveCars(keys) {
    for (const e of entities) {
      if (e.kind !== 'car' || !e.wheels) continue;
      const dir = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
        - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      if (dir === 0) continue;
      for (const wid of e.wheels) {
        const wheelPts = entityPoints(wid);
        const hub = phys.points[wheelPts[0]];
        for (const pi of wheelPts) {
          const p = phys.points[pi];
          if (p.kind !== 'wheel') continue;
          const dx = p.x - hub.x;
          const dy = p.y - hub.y;
          const len = Math.hypot(dx, dy) || 1;
          p.x -= (dy / len) * dir * 2.2;
          p.y -= (-dx / len) * dir * 2.2;
        }
      }
    }
  }

  function step(dt, keys) {
    driveCars(keys);
    const before = phys.broken;
    phys.step(dt, random);
    if (phys.broken > before) collapses += phys.broken - before;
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
    get message() { return message; },
    set message(m) { message = m; },
    get parts() { return parts; },
    get collapses() { return collapses; },
    get ballsDropped() { return ballsDropped; },
    get score() { return parts * 10 + collapses * 5 + ballsDropped * 2; },
    addPlank,
    addBox,
    addBall,
    addWheel,
    addRope,
    addWrecker,
    addCar,
    entityAt: nearestEntity,
    pointAt: nearestPoint,
    removeEntityById,
    entityPoints,
    clear,
    presetTower,
    presetBridge,
    presetCar,
    rainBalls,
    step,
    reset,
  };
}
