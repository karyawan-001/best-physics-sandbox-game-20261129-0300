// Gravity Yard — everything the player sees: the yard, the toolbar, the HUD
// and the title / pause panels. Canvas 2D, flat colours, no assets.
//
// The renderer never touches the simulation: it reads world + phys and paints.
// All sizes are in logical field units (1280x480); the view letterboxes the
// field into the real canvas, so a screenshot always shows the whole yard.
import { FIELD, FONT, PALETTE, TOOLS, ACTIONS, BEST_KEY } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

// Toolbar geometry — input.js and the shots rely on these exact numbers.
const TOOL_W = 118;
const TOOL_GAP = 8;
const TOOL_Y = 8;
const TOOL_H = 40;
const TOOL_PITCH = TOOL_W + TOOL_GAP;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // ---- view fitting -------------------------------------------------------
  function fit() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }

  // ---- tiny drawing helpers ----------------------------------------------
  function label(str, x, y, size, color, align = 'left', weight = '') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }
  function box(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function line(x1, y1, x2, y2, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function disc(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function toolbarRect(i) {
    return { x: 12 + i * TOOL_PITCH, y: TOOL_Y, w: TOOL_W, h: TOOL_H };
  }
  function toolAt(px, py) {
    if (py < TOOL_Y || py > TOOL_Y + TOOL_H) return null;
    for (let i = 0; i < TOOLS.length; i += 1) {
      const r = toolbarRect(i);
      if (px >= r.x && px <= r.x + r.w) return TOOLS[i].id;
    }
    return null;
  }

  // ---- the yard ------------------------------------------------------------
  function paintSkyAndGround() {
    box(0, FIELD.toolbarH, FIELD.width, FIELD.groundY - FIELD.toolbarH, PALETTE.sky);
    // Faint vertical guides so the player can judge distances.
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= FIELD.width; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, FIELD.toolbarH);
      ctx.lineTo(x, FIELD.groundY);
      ctx.stroke();
    }
    box(0, FIELD.groundY - 6, FIELD.width, 6, PALETTE.groundTop);
    box(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY, PALETTE.ground);
    // Ground ticks: little notches along the dirt so motion reads.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 20; x < FIELD.width; x += 60) ctx.fillRect(x, FIELD.groundY + 14, 26, 4);
  }

  function stickStyle(s) {
    const stressed = s.stress > s.breakAt * 0.9;
    if (stressed) return { color: PALETTE.danger, width: 11, stressed: true };
    if (s.kind === 'rope') return { color: PALETTE.rope, width: 2, stressed: false };
    if (s.kind === 'metal') return { color: PALETTE.metal, width: 5, stressed: false };
    return { color: PALETTE.wood, width: 9, stressed: false };
  }

  function paintSticks(phys) {
    for (const s of phys.sticks) {
      if (!s.alive) continue;
      const a = phys.points[s.a];
      const b = phys.points[s.b];
      if (!a || !b || a.dead || b.dead) continue;
      const st = stickStyle(s);
      line(a.x, a.y, b.x, b.y, st.color, st.width);
      if (s.kind === 'wood' && !st.stressed) {
        line(a.x, a.y, b.x, b.y, PALETTE.woodDark, 2);
      }
      if (st.stressed) {
        // A beam about to snap flashes red and gets a dashed outline, so the
        // player sees the structure failing before it actually does.
        ctx.save();
        ctx.setLineDash([6, 5]);
        line(a.x, a.y, b.x, b.y, 'rgba(255,93,93,0.7)', 14);
        ctx.restore();
      }
      // Joint bolts: a small dot at each live joint makes trusses read as
      // built structures instead of loose lines.
      if (s.kind !== 'rope') {
        disc(a.x, a.y, 2.5, 'rgba(0,0,0,0.35)');
        disc(b.x, b.y, 2.5, 'rgba(0,0,0,0.35)');
      }
    }
  }

  function paintPoints(phys) {
    for (const p of phys.points) {
      if (p.dead) continue;
      if (p.kind === 'anchor') {
        box(p.x - 6, p.y - 6, 12, 12, PALETTE.accent);
        continue;
      }
      if (p.kind === 'ball' || p.kind === 'wrecker') {
        disc(p.x, p.y, p.r, p.kind === 'wrecker' ? PALETTE.wreck : PALETTE.ball);
        disc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.25, 'rgba(255,255,255,0.75)');
        if (p.kind === 'wrecker') label('!', p.x, p.y + 5, 18, '#fff', 'center', '800');
        continue;
      }
      if (p.kind === 'wheel') {
        // Tyre, hub, and four spokes that show the wheel spinning.
        disc(p.x, p.y, p.r, PALETTE.wheel);
        ctx.strokeStyle = PALETTE.metal;
        ctx.lineWidth = 2;
        for (let k = 0; k < 4; k += 1) {
          const a = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(a) * p.r * 0.92, p.y + Math.sin(a) * p.r * 0.92);
          ctx.stroke();
        }
        disc(p.x, p.y, Math.max(2, p.r * 0.4), PALETTE.wheelHub);
      }
    }
  }

  function paintCrates(world) {
    const phys = world.phys;
    for (const e of world.entities) {
      if (e.kind !== 'box') continue;
      const pts = world.entityPoints(e.id).map((i) => phys.points[i]);
      if (pts.length < 4 || pts.some((p) => !p || p.dead)) continue;
      ctx.fillStyle = PALETTE.crate;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < 4; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4a7a3d';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Cross-brace: two diagonals so a crate reads as nailed timber.
      line(pts[0].x, pts[0].y, pts[2].x, pts[2].y, 'rgba(0,0,0,0.3)', 2);
      line(pts[1].x, pts[1].y, pts[3].x, pts[3].y, 'rgba(0,0,0,0.3)', 2);
      const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
      const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
      label('✕', cx, cy + 6, 18, 'rgba(0,0,0,0.45)', 'center', '700');
    }
  }

  // ---- toolbar + HUD ---------------------------------------------------------
  function paintToolbar(world) {
    box(0, 0, FIELD.width, FIELD.toolbarH, PALETTE.toolbar);
    box(0, FIELD.toolbarH - 2, FIELD.width, 2, PALETTE.toolbarEdge);
    for (let i = 0; i < TOOLS.length; i += 1) {
      const t = TOOLS[i];
      const r = toolbarRect(i);
      const active = world.tool === t.id;
      box(r.x, r.y, r.w, r.h, active ? PALETTE.accent : '#2b3850');
      ctx.strokeStyle = active ? '#fff' : PALETTE.toolbarEdge;
      ctx.lineWidth = active ? 2 : 1;
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      label(`${t.key} ${t.label}`, r.x + r.w / 2, r.y + 17, 13, active ? '#111' : PALETTE.text, 'center', '700');
      label(t.hint, r.x + r.w / 2, r.y + 33, 9, active ? '#333' : PALETTE.muted, 'center');
    }
    label('GRAVITY YARD', 12 + TOOLS.length * TOOL_PITCH + 8, 32, 15, PALETTE.accent, 'left', '800');
  }

  function readBest() {
    try { return Number(window.localStorage.getItem(BEST_KEY) ?? 0) || 0; } catch { return 0; }
  }
  function saveBest(v) {
    try { window.localStorage.setItem(BEST_KEY, String(v)); } catch { /* storage unavailable */ }
  }

  function paintHud(world, screen, gravityOn) {
    // Best score persists across visits; the HUD shows it beside the live
    // score so every session has something to beat.
    let best = readBest();
    if (world.score > best) { best = world.score; saveBest(best); }
    box(12, FIELD.height - 34, 560, 26, PALETTE.panel);
    label(
      `PARTS ${world.parts}   BREAKS ${world.collapses}   SCORE ${world.score}   BEST ${best}`,
      22, FIELD.height - 16, 13, PALETTE.text, 'left', '700',
    );
    const stressed = world.phys.stressed;
    const windArrow = world.phys.wind > 10 ? '→' : world.phys.wind < -10 ? '←' : '—';
    const stressNote = stressed > 0 ? `   ⚠ ${stressed} BEAM${stressed === 1 ? '' : 'S'} STRESSED` : '';
    label(
      `GRAVITY ${gravityOn ? 'ON' : 'OFF'}   WIND ${windArrow}${stressNote}`,
      580, FIELD.height - 16, 13, stressed > 0 ? PALETTE.danger : PALETTE.muted, 'left',
    );
    label(world.message, FIELD.width - 12, FIELD.height - 16, 13, PALETTE.accent, 'right');
    const actions = ACTIONS.map((a) => `${a.key}: ${a.label}`).join('   ');
    label(actions, FIELD.width / 2, FIELD.toolbarH + 20, 11, PALETTE.muted, 'center');

    if (screen === SCREEN_TITLE) {
      // A centred panel, not a full-screen dim — the yard stays visible behind it.
      const px = FIELD.width / 2 - 380;
      box(px, 130, 760, 170, 'rgba(10,14,24,0.82)');
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, 131, 758, 168);
      label('GRAVITY YARD', FIELD.width / 2, 190, 52, PALETTE.accent, 'center', '800');
      label('Build it. Break it. A physics sandbox.', FIELD.width / 2, 224, 20, PALETTE.text, 'center');
      label('Drag planks • drop crates, balls & wheels • swing the wrecker • quake it', FIELD.width / 2, 252, 15, PALETTE.muted, 'center');
      label('Press SPACE or click to play', FIELD.width / 2, 286, 18, PALETTE.accent, 'center', '700');
    } else if (screen === SCREEN_PAUSED) {
      box(0, FIELD.toolbarH, FIELD.width, FIELD.height - FIELD.toolbarH, 'rgba(10,14,24,0.6)');
      label('PAUSED', FIELD.width / 2, 240, 44, PALETTE.text, 'center', '800');
      label('Press P to resume', FIELD.width / 2, 276, 16, PALETTE.muted, 'center');
    }
  }

  function paintGhost(ghost) {
    ctx.save();
    ctx.setLineDash([8, 6]);
    line(ghost.x1, ghost.y1, ghost.x2, ghost.y2, PALETTE.ghost, 9);
    ctx.restore();
  }

  // ---- public ---------------------------------------------------------------
  function draw(world, screen, gravityOn, ghost) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    box(0, 0, canvas.width, canvas.height, PALETTE.backdrop);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    paintSkyAndGround();
    paintSticks(world.phys);
    paintPoints(world.phys);
    paintCrates(world);
    if (ghost) paintGhost(ghost);
    paintToolbar(world);
    paintHud(world, screen, gravityOn);
  }

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((clientY - rect.top) / rect.height) * canvas.height;
    return { x: (sx - view.x) / view.scale, y: (sy - view.y) / view.scale };
  }

  fit();
  window.addEventListener('resize', fit);
  return { draw, toolAt, toolbarRect, toLogical, view };
}
