// Gravity Yard — the physics. A hand-written Verlet engine: points with an
// old position (so velocity is just where a point was a step ago), distance
// links between them that snap when overstretched, and circle collisions
// with a real bounce. No library, no network — just the field in config.js.
//
// How a step works: every point falls (integrate), then the solver runs a
// few passes that pull links back to their length, push points out of the
// ground / walls / planks, and push overlapping circles apart. A link whose
// stretch passes its break point snaps, and its stretch is reported as
// stress so the renderer can flash a beam before it goes.
import { FIELD, GRAVITY, ITERATIONS } from './config.js';

// How bouncy each kind of point is: a ball springs back, a wrecking ball
// thuds, a wheel rolls off with a little hop, everything else barely bounces.
const BOUNCE = { ball: 0.55, wrecker: 0.3, wheel: 0.35 };
const DEFAULT_BOUNCE = 0.2;
// A plank end snaps onto a joint this close, so trusses share one point.
const SNAP_RADIUS = 6;
// Slower than this closing speed (px per step) a contact just rests —
// without it, resting balls jitter forever on the ground.
const REST_SPEED = 1;
// Air drag: a touch under 1, so nothing keeps its speed forever.
const DRAG = 0.999;
// Wind strength (px/s^2) when the player toggles it on.
const WIND_PUSH = 80;
// Half the thickness of a plank, for point-vs-plank hits.
const PLANK_HALF = 2;

function bounceOf(point) {
  return BOUNCE[point.kind] ?? DEFAULT_BOUNCE;
}

// A point's velocity, read from where it was a step ago. Read it BEFORE
// moving the point: once the position is clamped or pushed, the old
// position no longer says how fast the point was going, and the bounce
// comes out wrong.
function speedOf(point) {
  return { x: point.x - point.px, y: point.y - point.py };
}

export function createPhysics() {
  const points = [];
  const sticks = [];
  let broken = 0;
  let stressed = 0;

  const phys = {
    points,
    sticks,
    get broken() { return broken; },
    get stressed() { return stressed; },
    gravityScale: 1,
    wind: 0,
    addPoint,
    findPoint,
    addStick,
    removeEntity,
    clear,
    step,
    quake,
    blow,
  };

  // ---- building -----------------------------------------------------------
  function addPoint(x, y, r, opts = {}) {
    const fixed = opts.fixed === true;
    const point = {
      x, y, px: x, py: y,
      r,
      entity: opts.entity ?? 0,
      kind: opts.kind ?? 'point',
      fixed,
      dead: false,
      invMass: fixed ? 0 : (opts.invMass ?? 1),
    };
    points.push(point);
    return points.length - 1;
  }

  function findPoint(x, y) {
    let best = -1;
    let bestD = SNAP_RADIUS;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.dead || p.fixed) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function addStick(a, b, opts = {}) {
    const pa = points[a];
    const pb = points[b];
    const rest = Math.max(Math.hypot(pb.x - pa.x, pb.y - pa.y), 0.001);
    const stick = {
      a, b, rest,
      breakAt: opts.breakAt ?? 1.2,
      kind: opts.kind ?? 'wood',
      rope: opts.rope === true,
      alive: true,
      stress: 1,
    };
    sticks.push(stick);
    return sticks.length - 1;
  }

  function removeEntity(id) {
    for (const p of points) {
      if (p.entity === id) p.dead = true;
    }
    for (let i = sticks.length - 1; i >= 0; i -= 1) {
      const s = sticks[i];
      if (points[s.a].dead || points[s.b].dead) sticks.splice(i, 1);
    }
  }

  function clear() {
    points.length = 0;
    sticks.length = 0;
    broken = 0;
    stressed = 0;
    phys.gravityScale = 1;
    phys.wind = 0;
  }

  // ---- chaos ---------------------------------------------------------------
  // A random shove to every loose point — enough to topple a tower.
  function quake() {
    for (const p of points) {
      if (p.dead || p.fixed) continue;
      p.px -= (Math.random() * 2 - 1) * 8;
      p.py -= (Math.random() * 2 - 1) * 6;
    }
  }

  // dir is +1 or -1: the wind blows right or left until toggled again.
  function blow(dir) {
    phys.wind = dir * WIND_PUSH;
  }

  // ---- one step -------------------------------------------------------------
  function step(dt, _random) {
    integrate(dt);
    for (let pass = 0; pass < ITERATIONS; pass += 1) {
      solveSticks();
      collideBounds();
      collidePlanks();
      collideCircles();
    }
    applyGroundFriction();
    breakSticks();
    refreshStress();
  }

  // The floor drags sideways motion — but only once per step. The solver
  // runs several passes per step, and friction in every pass would stop a
  // rolling wheel dead. It is strong (a point keeps 40% of its sideways
  // speed per step): the grip is what turns the motor's spin into forward
  // motion — at 0.75 the car barely moved, at full grip it launched.
  function applyGroundFriction() {
    for (const p of points) {
      if (p.dead || p.fixed) continue;
      if (p.y + p.r < FIELD.groundY - 1) continue;
      const vx = speedOf(p).x;
      p.px = p.x - vx * 0.4;
    }
  }

  // After the solver has settled: a link still stretched past its break
  // point snaps, and is counted. Judged once per step, never mid-pass.
  function breakSticks() {
    for (const s of sticks) {
      if (s.alive && s.stress > s.breakAt) {
        s.alive = false;
        broken += 1;
      }
    }
  }

  // Verlet: a point keeps its old velocity (with a whisper of drag), then
  // gravity and wind pull it. Fixed and dead points never move.
  function integrate(dt) {
    const fall = GRAVITY * phys.gravityScale * dt * dt;
    const push = phys.wind * dt * dt;
    for (const p of points) {
      if (p.dead || p.fixed) continue;
      const vx = (p.x - p.px) * DRAG;
      const vy = (p.y - p.py) * DRAG;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + push;
      p.y += vy + fall;
    }
  }

  // Pull every link back to its rest length, split by inverse mass so a
  // heavy wrecking ball drags a light rope point further than the reverse.
  // Ropes only pull — slack rope does nothing. Snapping is judged only
  // after the passes settle (see breakSticks): a link that is only
  // stretched for a moment while the solver catches up is not broken.
  function solveSticks() {
    for (const s of sticks) {
      if (!s.alive) continue;
      const a = points[s.a];
      const b = points[s.b];
      if (a.dead || b.dead) { s.alive = false; continue; }
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0) continue;
      s.stress = dist / s.rest;
      if (s.rope && dist <= s.rest) continue;
      const w = a.invMass + b.invMass;
      if (w === 0) continue;
      const pull = (dist - s.rest) / dist;
      const fa = (a.invMass / w) * pull;
      const fb = (b.invMass / w) * pull;
      a.x += dx * fa;
      a.y += dy * fa;
      b.x -= dx * fb;
      b.y -= dy * fb;
    }
  }

  // Keep points inside the yard: the dirt floor, the two side walls and the
  // underside of the toolbar. A fast hit bounces (restitution by kind); a
  // slow one just rests. The floor also drags sideways motion — friction.
  function collideBounds() {
    for (const p of points) {
      if (p.dead || p.fixed) continue;
      const e = bounceOf(p);
      if (p.y + p.r > FIELD.groundY) {
        // Read the speed before clamping the position: the floor would
        // otherwise eat the depth the point sank in one step, and with it
        // the bounce.
        const vy = speedOf(p).y;
        p.y = FIELD.groundY - p.r;
        p.py = vy > REST_SPEED ? p.y + vy * e : p.y;
      }
      if (p.y - p.r < FIELD.toolbarH) {
        const vy = speedOf(p).y;
        p.y = FIELD.toolbarH + p.r;
        p.py = -vy > REST_SPEED ? p.y + vy * e : p.y;
      }
      if (p.x - p.r < 0) {
        const vx = speedOf(p).x;
        p.x = p.r;
        p.px = -vx > REST_SPEED ? p.x + vx * e : p.x;
      }
      if (p.x + p.r > FIELD.width) {
        const vx = speedOf(p).x;
        p.x = FIELD.width - p.r;
        p.px = vx > REST_SPEED ? p.x + vx * e : p.x;
      }
    }
  }

  // A point resting on a plank: push it out of the beam along the closest
  // point of the segment, then bounce or rest along that same normal. A
  // link's own endpoints are skipped — they are already held by the link.
  // So is any point of the same thing as an endpoint: a wheel's rim rides
  // right past its own axle, and a rim point must not be shoved by the
  // axle it spins on — that shove, four times a revolution, is what rocked
  // the car instead of driving it. The beams still stop anything else:
  // a ball, a loose wheel or another car's parts are all different things.
  function collidePlanks() {
    for (let pi = 0; pi < points.length; pi += 1) {
      const p = points[pi];
      if (p.dead || p.fixed) continue;
      for (const s of sticks) {
        if (!s.alive || s.a === pi || s.b === pi) continue;
        const a = points[s.a];
        const b = points[s.b];
        if (p.entity !== 0 && (p.entity === a.entity || p.entity === b.entity)) continue;
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const len2 = abx * abx + aby * aby;
        if (len2 === 0) continue;
        let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const cx = a.x + abx * t;
        const cy = a.y + aby * t;
        let nx = p.x - cx;
        let ny = p.y - cy;
        let dist = Math.hypot(nx, ny);
        const minDist = p.r + PLANK_HALF;
        if (dist >= minDist) continue;
        if (dist === 0) { nx = -aby; ny = abx; dist = Math.hypot(nx, ny); }
        nx /= dist;
        ny /= dist;
        // Read the velocity before pushing the point out: the push itself
        // would otherwise count as motion and corrupt the bounce.
        const { x: vx, y: vy } = speedOf(p);
        const overlap = minDist - dist;
        p.x += nx * overlap;
        p.y += ny * overlap;
        const vn = vx * nx + vy * ny;
        if (vn < -REST_SPEED) {
          const k = 1 + bounceOf(p);
          p.px = p.x - (vx - k * vn * nx);
          p.py = p.y - (vy - k * vn * ny);
        } else if (vn < 0) {
          p.px = p.x - (vx - vn * nx);
          p.py = p.y - (vy - vn * ny);
        }
      }
    }
  }

  // Two circles overlapping: push them apart by inverse mass, then trade
  // velocity along the line between them — the softer bounce of the two wins.
  // A point that is part of a structure (a plank joint, a crate corner, an
  // anchor) counts as four times heavier — but only against a ball or a
  // wrecking ball. A ball dropped on a truss joint should bounce off it,
  // not punch the joint down and snap the beam under it. Against a wheel,
  // the joint keeps its real weight: a wheel rolling into the foot of a
  // ramp has to push the ramp's end point aside, or the point acts like a
  // wall and launches the car into the air.
  function heft(point, other) {
    const heavy = point.kind === 'plank' || point.kind === 'box' || point.kind === 'anchor';
    const light = other.kind === 'ball' || other.kind === 'wrecker';
    return heavy && light ? 0.25 : 1;
  }

  function isWheelVsStructure(a, b) {
    const structural = (p) => p.kind === 'plank' || p.kind === 'box' || p.kind === 'anchor';
    return (a.kind === 'wheel' && structural(b)) || (b.kind === 'wheel' && structural(a));
  }

  function collideCircles() {
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      if (a.dead || a.fixed) continue;
      for (let j = i + 1; j < points.length; j += 1) {
        const b = points[j];
        if (b.dead) continue;
        // A wheel never shoves a structure's corner points: the wheel
        // already meets the structure through its beams (collidePlanks), and
        // the corner points are what a wheel's own chassis is built from —
        // letting them shove each other wastes the motor and rocks the car.
        // A wheel still cannot pass through a crate or a ramp: the beams
        // stop it.
        if (isWheelVsStructure(a, b)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.r + b.r;
        const dist2 = dx * dx + dy * dy;
        if (dist2 >= minDist * minDist || dist2 === 0) continue;
        const dist = Math.sqrt(dist2);
        const nx = dx / dist;
        const ny = dy / dist;
        const wa = a.invMass * heft(a, b);
        const wb = b.invMass * heft(b, a);
        const w = wa + wb;
        if (w === 0) continue;
        // Velocities first: separating the circles moves them, and that
        // movement must not count as velocity in the bounce below.
        const avx = a.x - a.px;
        const avy = a.y - a.py;
        const bvx = b.x - b.px;
        const bvy = b.y - b.py;
        const overlap = minDist - dist;
        a.x -= nx * overlap * (wa / w);
        a.y -= ny * overlap * (wa / w);
        b.x += nx * overlap * (wb / w);
        b.y += ny * overlap * (wb / w);
        const rvx = avx - bvx;
        const rvy = avy - bvy;
        const vn = rvx * nx + rvy * ny;
        if (vn < -REST_SPEED) {
          const e = Math.min(bounceOf(a), bounceOf(b));
          const impulse = (-(1 + e) * vn) / w;
          a.px -= impulse * wa * nx;
          a.py -= impulse * wa * ny;
          b.px += impulse * wb * nx;
          b.py += impulse * wb * ny;
        }
      }
    }
  }

  // How many live links are within 10% of snapping — the HUD warning count.
  function refreshStress() {
    let count = 0;
    for (const s of sticks) {
      if (s.alive && s.stress > s.breakAt * 0.9) count += 1;
    }
    stressed = count;
  }

  return phys;
}
