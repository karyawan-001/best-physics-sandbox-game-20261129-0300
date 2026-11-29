// Drawing only: the yard, the toolbar, the HUD and the panels. Canvas 2D, flat colours.
import { FIELD, FONT, PALETTE, TOOLS, ACTIONS, BEST_KEY } from './config.js';

export const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }
  function text(v, x, y, size, color, align = 'left', weight = '') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    ctx.fillText(v, x, y);
  }
  function toolbarRect(i) {
    const w = 118, gap = 8, x0 = 12 + i * (w + gap);
    return { x: x0, y: 8, w, h: 40 };
  }
  function toolAt(px, py) {
    // px,py in logical field coords
    if (py < 8 || py > 48) return null;
    for (let i = 0; i < TOOLS.length; i += 1) {
      const r = toolbarRect(i);
      if (px >= r.x && px <= r.x + r.w) return TOOLS[i].id;
    }
    return null;
  }
  function drawToolbar(world) {
    ctx.fillStyle = PALETTE.toolbar;
    ctx.fillRect(0, 0, FIELD.width, FIELD.toolbarH);
    ctx.fillStyle = PALETTE.toolbarEdge;
    ctx.fillRect(0, FIELD.toolbarH - 2, FIELD.width, 2);
    for (let i = 0; i < TOOLS.length; i += 1) {
      const t = TOOLS[i], r = toolbarRect(i);
      const active = world.tool === t.id;
      ctx.fillStyle = active ? PALETTE.accent : '#2b3850';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = active ? '#fff' : PALETTE.toolbarEdge;
      ctx.lineWidth = active ? 2 : 1;
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      text(`${t.key} ${t.label}`, r.x + r.w / 2, r.y + 17, 13, active ? '#111' : PALETTE.text, 'center', '700');
      text(t.hint, r.x + r.w / 2, r.y + 33, 9, active ? '#333' : PALETTE.muted, 'center');
    }
    text('GRAVITY YARD', 12 + TOOLS.length * 126 + 8, 32, 15, PALETTE.accent, 'left', '800');
  }
  function drawField(world) {
    const phys = world.phys;
    // sky + ground
    ctx.fillStyle = PALETTE.sky; ctx.fillRect(0, FIELD.toolbarH, FIELD.width, FIELD.groundY - FIELD.toolbarH);
    ctx.fillStyle = PALETTE.groundTop; ctx.fillRect(0, FIELD.groundY - 6, FIELD.width, 6);
    ctx.fillStyle = PALETTE.ground; ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    // faint grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    for (let x = 0; x <= FIELD.width; x += 80) { ctx.beginPath(); ctx.moveTo(x, FIELD.toolbarH); ctx.lineTo(x, FIELD.groundY); ctx.stroke(); }
    // sticks — a beam within 10% of snapping flashes red so the player can see
    // the structure failing before it does (stress comes from physics.js)
    for (const s of phys.sticks) {
      if (!s.alive) continue;
      const a = phys.points[s.a], b = phys.points[s.b];
      if (a.dead || b.dead) continue;
      const stressed = s.stress > s.breakAt * 0.9;
      ctx.strokeStyle = stressed ? PALETTE.danger : s.kind === 'metal' ? PALETTE.metal : s.kind === 'rope' ? PALETTE.rope : PALETTE.wood;
      ctx.lineWidth = stressed ? 11 : s.kind === 'rope' ? 2 : s.kind === 'metal' ? 5 : 9;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      if (s.kind === 'wood' && !stressed) {
        ctx.strokeStyle = PALETTE.woodDark; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    // points: balls, wheels, crates corners
    for (const p of phys.points) {
      if (p.dead) continue;
      if (p.kind === 'anchor') {
        ctx.fillStyle = PALETTE.accent;
        ctx.fillRect(p.x - 6, p.y - 6, 12, 12);
        continue;
      }
      if (p.kind === 'ball' || p.kind === 'wrecker') {
        ctx.fillStyle = p.kind === 'wrecker' ? PALETTE.wreck : PALETTE.ball;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath(); ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.25, 0, Math.PI * 2); ctx.fill();
        if (p.kind === 'wrecker') { ctx.fillStyle = '#fff'; text('!', p.x, p.y + 5, 18, '#fff', 'center', '800'); }
        continue;
      }
      if (p.kind === 'wheel') {
        ctx.fillStyle = PALETTE.wheel;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = PALETTE.wheelHub;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, p.r * 0.4), 0, Math.PI * 2); ctx.fill();
      }
    }
    // crate faces: fill quads of box entities
    for (const e of world.entities) {
      if (e.kind !== 'box') continue;
      const pts = world.entityPoints(e.id).map((i) => phys.points[i]);
      if (pts.length < 4 || pts.some((p) => p.dead)) continue;
      ctx.fillStyle = PALETTE.crate;
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < 4; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#4a7a3d'; ctx.lineWidth = 2; ctx.stroke();
      const cx = pts.reduce((s, p) => s + p.x, 0) / 4, cy = pts.reduce((s, p) => s + p.y, 0) / 4;
      text('✕', cx, cy + 6, 18, 'rgba(0,0,0,0.45)', 'center', '700');
    }
  }
  function drawHud(world, screen, gravityOn) {
    // Best score persists across visits (config BEST_KEY); the HUD shows it
    // beside the live score so a session has something to beat.
    let best = 0;
    try { best = Number(window.localStorage.getItem(BEST_KEY) ?? 0) || 0; } catch { best = 0; }
    if (world.score > best) {
      best = world.score;
      try { window.localStorage.setItem(BEST_KEY, String(best)); } catch { /* storage unavailable */ }
    }
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(12, FIELD.height - 34, 560, 26);
    text(`PARTS ${world.parts}   BREAKS ${world.collapses}   SCORE ${world.score}   BEST ${best}`, 22, FIELD.height - 16, 13, PALETTE.text, 'left', '700');
    const stressed = world.phys.stressed;
    text(`GRAVITY ${gravityOn ? 'ON' : 'OFF'}   WIND ${world.phys.wind > 10 ? '→' : world.phys.wind < -10 ? '←' : '—'}${stressed > 0 ? `   ⚠ ${stressed} BEAM${stressed === 1 ? '' : 'S'} STRESSED` : ''}`, 580, FIELD.height - 16, 13, stressed > 0 ? PALETTE.danger : PALETTE.muted, 'left');
    text(world.message, FIELD.width - 12, FIELD.height - 16, 13, PALETTE.accent, 'right');
    const actions = ACTIONS.map((a) => `${a.key}: ${a.label}`).join('   ');
    text(actions, FIELD.width / 2, FIELD.toolbarH + 20, 11, PALETTE.muted, 'center');
    if (screen === SCREEN_TITLE) {
      // A centred panel, not a full-screen dim — the yard stays visible behind it.
      ctx.fillStyle = 'rgba(10,14,24,0.82)';
      ctx.fillRect(FIELD.width / 2 - 380, 130, 760, 170);
      ctx.strokeStyle = PALETTE.accent; ctx.lineWidth = 2;
      ctx.strokeRect(FIELD.width / 2 - 380 + 1, 131, 758, 168);
      text('GRAVITY YARD', FIELD.width / 2, 190, 52, PALETTE.accent, 'center', '800');
      text('Build it. Break it. A physics sandbox.', FIELD.width / 2, 224, 20, PALETTE.text, 'center');
      text('Drag planks • drop crates, balls & wheels • swing the wrecker • quake it', FIELD.width / 2, 252, 15, PALETTE.muted, 'center');
      text('Press SPACE or click to play', FIELD.width / 2, 286, 18, PALETTE.accent, 'center', '700');
    } else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(10,14,24,0.6)'; ctx.fillRect(0, FIELD.toolbarH, FIELD.width, FIELD.height - FIELD.toolbarH);
      text('PAUSED', FIELD.width / 2, 240, 44, PALETTE.text, 'center', '800');
      text('Press P to resume', FIELD.width / 2, 276, 16, PALETTE.muted, 'center');
    }
  }
  function draw(world, screen, gravityOn, ghost) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawField(world);
    if (ghost) {
      ctx.strokeStyle = PALETTE.ghost; ctx.lineWidth = 9; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(ghost.x1, ghost.y1); ctx.lineTo(ghost.x2, ghost.y2); ctx.stroke();
      ctx.setLineDash([]);
    }
    drawToolbar(world);
    drawHud(world, screen, gravityOn);
  }
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) / rect.width * canvas.width;
    const sy = (clientY - rect.top) / rect.height * canvas.height;
    return { x: (sx - view.x) / view.scale, y: (sy - view.y) / view.scale };
  }
  resize();
  window.addEventListener('resize', resize);
  return { draw, toolAt, toolbarRect, toLogical, view };
}
