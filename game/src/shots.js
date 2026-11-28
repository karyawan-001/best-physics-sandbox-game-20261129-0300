// Screenshot scenes behind ?shot=start|motion|collapse|build.
// Each one builds with the real tools, then plays the real physics forward a fixed
// number of steps from a seeded world — so the frame is what a real game looks like.
import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const EMPTY_KEYS = new Set();
function run(world, seconds, keys = EMPTY_KEYS) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i += 1) world.step(STEP, keys);
}

export function stageShot(name, world) {
  if (name === 'motion') {
    // Bridge preset: let the suspension deck settle, then drop balls onto it
    // so they roll in the sag — parts in motion, deck holding.
    world.presetBridge();
    run(world, 1.5);
    world.addBall(520, 290, 14, false, 'player');
    world.addBall(620, 280, 14, false, 'player');
    world.addWheel(820, 290, 20, 'player');
    run(world, 0.9);
    world.message = 'Bridge holding… 2 balls rolling over it.';
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'collapse') {
    // Tower preset, wrecker swung into it, then a quake — mid-collapse.
    world.presetTower();
    world.addWrecker(430, 300);
    // swing the wrecker ball into the tower
    const wrecker = world.entities.find((e) => e.kind === 'wrecker');
    if (wrecker) {
      const pts = world.entityPoints(wrecker.id);
      const ball = world.phys.points[pts[pts.length - 1]];
      ball.x = 430; ball.px = 430 - 14; // give it a sideways velocity (~840 px/s)
      ball.y = 330; ball.py = 330;
    }
    run(world, 1.1);
    world.phys.quake();
    run(world, 0.9);
    world.phys.quake();
    run(world, 1.6);
    world.message = 'TOWER TOPPLING! Wrecker + quake did it.';
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'build') {
    // Car preset (parked, intact) plus a player-built mini truss tower with a
    // ball on top — the visible result of the player's construction.
    world.presetCar();
    const xs = [1100, 1160, 1220], ys = [424, 364, 304];
    for (const x of xs) for (let l = 0; l < 2; l += 1) world.addPlank(x, ys[l], x, ys[l + 1], 'player');
    for (let l = 1; l < 3; l += 1) {
      world.addPlank(xs[0], ys[l], xs[1], ys[l], 'player');
      world.addPlank(xs[1], ys[l], xs[2], ys[l], 'player');
    }
    world.addPlank(xs[0], ys[1], xs[1], ys[2], 'player');
    world.addPlank(xs[2], ys[1], xs[1], ys[2], 'player');
    world.addBall(1160, 260, 15, false, 'player');
    run(world, 0.8);
    world.message = 'You built a tower — the car is parked and ready!';
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // start (default): title screen over a settled tower.
  world.presetTower();
  run(world, 1.0);
  return { screen: SCREEN_TITLE, best: 0 };
}
