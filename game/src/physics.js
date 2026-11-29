// Verlet physics: points with mass, distance sticks, circle collisions.
// No engine library — this is the whole physics core, written for this game.
//
// One step, in order: integrate (gravity, wind, quake shake), then relax the
// constraints ITERATIONS times — sticks, bounds, point-vs-plank, circles.
// Balls bounce: circle and ground contacts reflect velocity with a restitution
// that depends on the point kind (balls 0.55, wreckers 0.3, everything else 0.2),
// so a dropped ball really does bounce, and a wrecking ball keeps its swing.
// Sticks report their stress (current length / rest length) so the renderer can
// flash a beam that is about to snap.
import { FIELD, GRAVITY, ITERATIONS } from './config.js';

// Restitution (bounciness) per point kind.
const RESTITUTION = { ball: 0.55, wrecker: 0.3, wheel: 0.35 };
const REST_DEFAULT = 0.2;
function restitutionOf(p) { return RESTITUTION[p.kind] ?? REST_DEFAULT; }

export function createPhysics() {
  const points = [];   // {x,y,px,py,r,invMass,fixed,entity,kind,dead}
  const sticks = [];   // {a,b,rest,breakAt,kind,alive,rope,stress}
  let wind = 0;        // px/s^2 sideways push, decays
  let gravityScale = 1;
  let shake = 0;       // remaining shake seconds
  let broken = 0;

  function addPoint(x, y, r, opts = {}) {
    const p = {
      x, y, px: x, py: y, r,
      invMass: opts.fixed ? 0 : (opts.invMass ?? 1),
      fixed: !!opts.fixed, entity: opts.entity ?? -1, kind: opts.kind ?? 'dot',
    };
    points.push(p);
    return points.length - 1;
  }

  /** A live point within maxD of (x,y), or -1: lets planks share a joint node. */
  function findPoint(x, y, maxD = 6) {
    let best = -1, bestD = maxD;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.dead) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function addStick(a, b, opts = {}) {
    const dx = points[b].x - points[a].x, dy = points[b].y - points[a].y;
    const s = {
      a, b, rest: Math.hypot(dx, dy) || 1,
      breakAt: opts.breakAt ?? 1.3, kind: opts.kind ?? 'wood',
      alive: true, rope: !!opts.rope, stress: 1,
    };
    sticks.push(s);
    return sticks.length - 1;
  }

  function removeEntity(entityId) {
    for (const p of points) if (p.entity === entityId) p.dead = true;
    for (const s of sticks) {
      if (points[s.a].entity === entityId || points[s.b].entity === entityId) s.alive = false;
    }
  }

  function clear() {
    points.length = 0; sticks.length = 0;
    broken = 0; wind = 0; shake = 0;
  }

  // ---- one step ----

  /** Move every free point by its velocity, plus gravity, wind and shake. */
  function integrate(dt, random) {
    const g = GRAVITY * gravityScale;
    const shakeX = shake > 0 ? (random() - 0.5) * 1800 * shake : 0;
    if (shake > 0) shake -= dt;
    if (wind !== 0) wind *= Math.pow(0.4, dt);
    const ax = (wind + shakeX) * dt * dt, ay = g * dt * dt;
    for (const p of points) {
      if (p.dead || p.fixed) continue;
      const vx = (p.x - p.px) * 0.995, vy = (p.y - p.py) * 0.995;
      p.px = p.x; p.py = p.y;
      p.x += vx + ax;
      p.y += vy + ay;
    }
  }

  /** Pull/push stick endpoints back to their rest length; snap overstretched ones. */
  function solveSticks() {
    for (const s of sticks) {
      if (!s.alive) continue;
      const a = points[s.a], b = points[s.b];
      if (a.dead || b.dead) { s.alive = false; continue; }
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      s.stress = d / s.rest;
      if (d > s.rest * s.breakAt) { s.alive = false; broken += 1; continue; }
      if (s.rope && d <= s.rest) continue; // a rope only pulls, never pushes
      const diff = (d - s.rest) / d;
      const w = a.invMass + b.invMass || 1;
      const wa = a.invMass / w, wb = b.invMass / w;
      const ox = dx * diff, oy = dy * diff;
      if (!a.fixed) { a.x += ox * wa; a.y += oy * wa; }
      if (!b.fixed) { b.x -= ox * wb; b.y -= oy * wb; }
    }
  }

  /** Keep points inside the field; the ground bounces and drags. */
  function collideBounds() {
    for (const p of points) {
      if (p.dead || p.fixed) continue;
      if (p.y + p.r > FIELD.groundY) {
        // Ground contact: reflect the vertical velocity with restitution, then
        // ground friction damps the slide.
        const vy = p.y - p.py;
        p.y = FIELD.groundY - p.r;
        p.py = p.y + vy * restitutionOf(p);
        p.px = p.x - (p.x - p.px) * 0.96;
      }
      if (p.y - p.r < FIELD.toolbarH) p.y = FIELD.toolbarH + p.r;
      if (p.x - p.r < 0) p.x = p.r;
      if (p.x + p.r > FIELD.width) p.x = FIELD.width - p.r;
    }
  }

  /** Push points out of plank segments, so balls rest on beams, not just on dots. */
  function collidePlanks() {
    for (let pi = 0; pi < points.length; pi += 1) {
      const p = points[pi];
      if (p.dead || p.fixed) continue;
      for (const s of sticks) {
        if (!s.alive) continue;
        const a = points[s.a], b = points[s.b];
        if (a.dead || b.dead || s.a === pi || s.b === pi) continue;
        // Skip a stick touching the point's own entity (its own frame).
        if (a.entity === p.entity || b.entity === p.entity) continue;
        const abx = b.x - a.x, aby = b.y - a.y;
        const len2 = abx * abx + aby * aby || 1;
        let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
        t = Math.max(0, Math.min(1, t));
        const cx = a.x + abx * t, cy = a.y + aby * t;
        let dx = p.x - cx, dy = p.y - cy;
        const d = Math.hypot(dx, dy), min = p.r + 2;
        if (d >= min || d === 0) continue;
        dx /= d; dy /= d;
        p.x = cx + dx * min; p.y = cy + dy * min;
      }
    }
  }

  /** Separate overlapping circles, and bounce them apart when closing. */
  function collideCircles() {
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      if (a.dead) continue;
      for (let j = i + 1; j < points.length; j += 1) {
        const b = points[j];
        if (b.dead || a.entity === b.entity) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const push = (min - d) / d;
        const w = a.invMass + b.invMass || 1;
        const wa = a.invMass / w, wb = b.invMass / w;
        if (!a.fixed) { a.x -= dx * push * wa; a.y -= dy * push * wa; }
        if (!b.fixed) { b.x += dx * push * wb; b.y += dy * push * wb; }
        // Bounce: if the pair is closing fast along the normal, reflect the
        // closing speed with restitution. In Verlet terms a velocity change is
        // a change of the previous position, so nudge px/py instead of x/y.
        // The 1 px/step floor (≈60 px/s) matters: without it, resting contacts
        // (a wheel rim leaning on its own chassis, a ball sitting on a plank)
        // bounce a little every step and pump jitter into the structure — the
        // car tipped over in testing until this floor was added. Below it the
        // positional separation above is enough.
        const avx = a.x - a.px, avy = a.y - a.py;
        const bvx = b.x - b.px, bvy = b.y - b.py;
        const closing = (bvx - avx) * nx + (bvy - avy) * ny;
        if (closing < -1) {
          const e = Math.min(restitutionOf(a), restitutionOf(b));
          const impulse = -(1 + e) * closing;
          if (!a.fixed) { a.px += impulse * wa * nx; a.py += impulse * wa * ny; }
          if (!b.fixed) { b.px -= impulse * wb * nx; b.py -= impulse * wb * ny; }
        }
      }
    }
  }

  function step(dt, random) {
    integrate(dt, random);
    for (let it = 0; it < ITERATIONS; it += 1) {
      solveSticks();
      collideBounds();
      collidePlanks();
      collideCircles();
    }
  }

  return {
    points, sticks,
    get broken() { return broken; },
    /** How many sticks are within 10% of snapping — the renderer flashes them. */
    get stressed() {
      let n = 0;
      for (const s of sticks) {
        if (s.alive && s.stress > s.breakAt * 0.9) n += 1;
      }
      return n;
    },
    get wind() { return wind; }, set wind(v) { wind = v; },
    get gravityScale() { return gravityScale; }, set gravityScale(v) { gravityScale = v; },
    addPoint, addStick, removeEntity, clear, step, findPoint,
    quake() { shake = 0.9; },
    blow(dir) { wind = dir * 900; },
  };
}
