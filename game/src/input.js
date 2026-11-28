// Mouse + keyboard for the yard. Mouse drags draw planks/ropes, clicks drop parts,
// grabs move them, eraser removes them. Keyboard picks tools and fires chaos actions.
import { TOOLS } from './config.js';

export function createInput(canvas, renderer, world, hooks) {
  const keys = new Set();
  let drag = null;   // {kind:'plank'|'rope'|'grab', x1,y1, x,y, point}
  let ghost = null;  // {x1,y1,x2,y2} shown while drawing a plank/rope

  function logical(event) { return renderer.toLogical(event.clientX, event.clientY); }

  canvas.addEventListener('pointerdown', (event) => {
    const p = logical(event);
    const toolId = renderer.toolAt(p.x, p.y);
    if (toolId) { world.tool = toolId; hooks.onTool(toolId); return; }
    if (p.y < 60) return;
    if (world.tool === 'plank' || world.tool === 'rope') {
      drag = { kind: world.tool, x1: p.x, y1: p.y, x: p.x, y: p.y };
      ghost = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    } else if (world.tool === 'grab') {
      const pi = world.pointAt(p.x, p.y, 30);
      if (pi >= 0) drag = { kind: 'grab', point: pi, x: p.x, y: p.y };
    } else if (world.tool === 'erase') {
      const e = world.entityAt(p.x, p.y, 30);
      if (e && e.kind !== 'anchor') { world.removeEntityById(e.id); hooks.onErase(e.label); }
    } else if (world.tool === 'box') { world.addBox(p.x, p.y, 44); hooks.onBuild('Crate dropped'); }
    else if (world.tool === 'ball') { world.addBall(p.x, p.y, 14 + Math.random() * 8); hooks.onBuild('Ball dropped'); }
    else if (world.tool === 'wheel') { world.addWheel(p.x, p.y, 22); hooks.onBuild('Wheel dropped'); }
    else if (world.tool === 'wreck') { world.addWrecker(p.x, p.y); hooks.onBuild('Wrecker hung — click it to swing'); }
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const p = logical(event);
    if (!drag) return;
    drag.x = p.x; drag.y = p.y;
    if (drag.kind === 'plank' || drag.kind === 'rope') ghost = { x1: drag.x1, y1: drag.y1, x2: p.x, y2: p.y };
    if (drag.kind === 'grab') {
      const pt = world.phys.points[drag.point];
      if (pt && !pt.dead) { pt.x = p.x; pt.y = p.y; pt.px = p.x; pt.py = p.y; }
    }
  });
  function endDrag() {
    if (!drag) return;
    if (drag.kind === 'plank') {
      const e = world.addPlank(drag.x1, drag.y1, drag.x, drag.y);
      if (e) hooks.onBuild('Plank built');
    } else if (drag.kind === 'rope') {
      const e = world.addRope(drag.x1, drag.y1, drag.x, drag.y);
      if (e) hooks.onBuild('Rope tied');
    }
    drag = null; ghost = null;
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { drag = null; ghost = null; });

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    const tool = TOOLS.find((t) => t.key === event.key);
    if (tool) { world.tool = tool.id; hooks.onTool(tool.id); return; }
    hooks.onKey(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  return { keys, get ghost() { return ghost; }, get dragging() { return !!drag; } };
}
