// Gravity Yard — boot and the one loop. Fixed 1/60 s steps, input every frame,
// renderer paints what is there. Screens: title, play, paused.
// ?seed=N fixes the pattern. ?shot=start|motion|collapse|build stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady.
import { FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { createInput } from './input.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, true, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let gravityOn = true;
  let lastBreaks = 0;
  const input = createInput(canvas, renderer, world, {
    onTool(id) { sound.click(); world.message = `Tool: ${id}.`; },
    onBuild(msg) { sound.build(); world.message = msg; status.textContent = msg; },
    onErase(label) { sound.click(); world.message = `${label} removed.`; },
    onKey(code) {
      if (screen !== SCREEN_PLAY && code !== 'Space' && code !== 'Enter') return;
      if (code === 'Space' || code === 'Enter') {
        if (screen === SCREEN_TITLE) { screen = SCREEN_PLAY; status.textContent = 'Playing. Build something!'; }
        else world.rainBalls(6);
      } else if (code === 'KeyP' || code === 'Escape') {
        screen = screen === SCREEN_PLAY ? SCREEN_PAUSED : SCREEN_PLAY;
      } else if (code === 'KeyE' && screen === SCREEN_PLAY) { world.phys.quake(); sound.thud(); world.message = 'QUAKE!'; }
      else if (code === 'KeyW' && screen === SCREEN_PLAY) { world.phys.blow(world.phys.wind > 0 ? -1 : 1); world.message = 'WIND!'; }
      else if (code === 'KeyG' && screen === SCREEN_PLAY) {
        gravityOn = !gravityOn;
        world.phys.gravityScale = gravityOn ? 1 : 0;
        world.message = gravityOn ? 'Gravity ON' : 'Gravity OFF — everything floats!';
      } else if (code === 'KeyT') { world.presetTower(); }
      else if (code === 'KeyB') { world.presetBridge(); }
      else if (code === 'KeyV') { world.presetCar(); }
      else if (code === 'KeyC') { world.clear(); world.presetTower(); world.message = 'Yard cleared — fresh tower.'; }
    },
  });
  let accumulator = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        world.step(STEP, input.keys);
        accumulator -= STEP;
      }
      if (world.collapses > lastBreaks) { sound.break_(); lastBreaks = world.collapses; }
    } else accumulator = 0;
    renderer.draw(world, screen, gravityOn, input.ghost);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
  });
  status.textContent = 'Gravity Yard. Press Space or click to play.';
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
