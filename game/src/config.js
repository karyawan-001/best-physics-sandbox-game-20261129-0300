// Gravity Yard — tuning numbers and colours in one place.
// Logical field is 1280x480 so a screenshot (max 1280x480) shows the whole yard.
export const FIELD = { width: 1280, height: 480, groundY: 424, toolbarH: 56 };
export const STEP = 1 / 60;
export const GRAVITY = 1500;
export const ITERATIONS = 4;
export const PALETTE = {
  backdrop: '#0e1420', sky: '#16233a', ground: '#3a2f22', groundTop: '#6b8f4e',
  toolbar: '#1d2739', toolbarEdge: '#33415e', text: '#f2f5f9', muted: '#9aa7bd',
  accent: '#ffc53d', wood: '#c98a3d', woodDark: '#8a5a22', metal: '#9fb3c8',
  rope: '#e8dcc3', ball: '#ff6b5e', crate: '#7fb069', wheel: '#2b2f3a',
  wheelHub: '#ffc53d', wreck: '#3d4454', ghost: 'rgba(255,197,61,0.55)',
  panel: 'rgba(13,19,32,0.88)', danger: '#ff5d5d', ok: '#7ee787',
};
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'gravity-yard.best';
export const TOOLS = [
  { id: 'plank', key: '1', label: 'PLANK', hint: 'drag to draw' },
  { id: 'box', key: '2', label: 'CRATE', hint: 'click to drop' },
  { id: 'ball', key: '3', label: 'BALL', hint: 'click to drop' },
  { id: 'wheel', key: '4', label: 'WHEEL', hint: 'click to drop' },
  { id: 'rope', key: '5', label: 'ROPE', hint: 'drag point to point' },
  { id: 'wreck', key: '6', label: 'WRECKER', hint: 'click to swing' },
  { id: 'grab', key: '7', label: 'GRAB', hint: 'drag parts' },
  { id: 'erase', key: '8', label: 'ERASE', hint: 'click a part' },
];
export const ACTIONS = [
  { key: 'SPACE', label: 'RAIN BALLS' }, { key: 'E', label: 'QUAKE' },
  { key: 'W', label: 'WIND' }, { key: 'G', label: 'GRAVITY' },
  { key: 'T / B / V', label: 'TOWER / BRIDGE / CAR' }, { key: 'C', label: 'CLEAR' },
];
