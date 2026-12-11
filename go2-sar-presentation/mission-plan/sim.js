// The robot's mission after navigation: drive to the drone's x, y, search it with next-best-view (our nbv.py, ported),
// find the person, close in, sit, go home. Values from SAR_Phase2/config/victim_config.yaml. Runs once at load and
// returns a timeline the slide plays back; also runs in node for tuning:  node mission-plan/sim.js
import { WALLS, ARENA, START, GO2_START, VICTIMS, OBSTACLE_SEGS, inObstacle, route } from './arena4.js';   // the real practice map 4

export const CFG = {
  full_mps: 0.33, search_mps: 0.165, turn_radps: 0.25, full_turn: 0.3,
  arrive_m: 1.0, halves: [1.25, 2.25], tile_m: 0.25, fill: 0.8, grid_m: 0.25, headings: 16,
  explore_m: 1.8, nbv_half_deg: 30, cam_half_deg: 30,   // as presented: the middle 60° of the ~70° lens, out to 1.8 m (lowest depth error in our tests)
  detect_m: 1.8, travel_w: 0.25, min_move: 0.4, pause_s: 1.8,
  min_gain: 0.25, lock_s: 2.0, approach_m: 0.55, report_m: 0.9, sit_s: 2.5, res: 0.1, clear_m: 0.35,
};
// Estimates 1 and 2 and both people are the real ones from practice map 4 (our pipeline's x, y; the bodies read off the stitched view).
export let EST = VICTIMS[1].est.slice();             // victim 2's estimate (4.589, 0.658): it landed on the hand that hangs over the long wall, so it is on the wrong side of it
export const PERSON = VICTIMS[1].body.slice(), PERSON_YAW = VICTIMS[1].yaw;   // the body, about 1.15 m away, north of the wall
export const EST0 = VICTIMS[0].est.slice();          // victim 1's estimate (0.884, 2.115), the ideal case: the person is right there
export const PERSON0 = VICTIMS[0].body.slice(), PERSON0_YAW = VICTIMS[0].yaw;   // in the small north-west room
let P_ = PERSON, Y_ = PERSON_YAW;

const segDist = (px, py, [x0, y0, x1, y1]) => { const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L)) : 0; return Math.hypot(px - x0 - t * dx, py - y0 - t * dy); };
const SEGS = WALLS.concat(OBSTACLE_SEGS);            // walls and the outlines of the objects on the floor: both stop the robot and its view
export const wallDist = (x, y) => { let m = Infinity; for (const w of SEGS) { const d = segDist(x, y, w); if (d < m) m = d; } return m; };
const inArena = (x, y) => x > ARENA.x0 && x < ARENA.x1 && y > ARENA.y0 && y < ARENA.y1 && !inObstacle(x, y);   // free floor: inside the walls, not inside an object
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// coverage field (the exploration map): 10 cm squares over the whole arena, so the camera marks floor all along the route,
// from the moment it leaves the start mat (the route dips below the start + estimates + 2.25 m box)
export function makeField() {
  const res = CFG.res, { x0, y0, x1, y1 } = ARENA;
  const w = Math.ceil((x1 - x0) / res - 1e-9), h = Math.ceil((y1 - y0) / res - 1e-9), N = w * h;
  const wall = new Uint8Array(N), free = new Uint8Array(N), seenAt = new Float32Array(N).fill(Infinity);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 + (i + .5) * res, y = y0 + (j + .5) * res, k = j * w + i;
    if (!inArena(x, y) || wallDist(x, y) < 0.06) wall[k] = 1; else free[k] = 1; }
  const idx = (x, y) => { const i = Math.floor((x - x0) / res), j = Math.floor((y - y0) / res); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
  return { res, x0, y0, w, h, wall, free, seenAt, idx, cx: i => x0 + (i + .5) * res, cy: j => y0 + (j + .5) * res };
}

const A = 72, ANG = Array.from({ length: A }, (_, a) => a * 2 * Math.PI / A);
function rayCells(F, x, y, R) {               // per ray: the cells it sees, out to R, stopped by walls
  const out = [], step = F.res / 2;
  for (const a of ANG) { const c = Math.cos(a), s = Math.sin(a), cells = [];
    for (let d = step; d <= R + 1e-9; d += step) { const k = F.idx(x + c * d, y + s * d); if (k < 0 || F.wall[k]) break; cells.push(k); }
    out.push(cells); }
  return out;
}
function markSeen(F, x, y, h, t) {           // what one analysed frame marks as seen
  const rays = rayCells(F, x, y, CFG.explore_m), half = CFG.cam_half_deg * Math.PI / 180;
  rays.forEach((cells, a) => { if (Math.abs(wrap(ANG[a] - h)) <= half) for (const k of cells) if (F.seenAt[k] > t) F.seenAt[k] = t; });
}
export function tiles(F, half, t) {           // [{x0,y0,x1,y1,frac}] tiles of the square with any free floor
  const n = Math.round(2 * half / CFG.tile_m), out = [];
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const tx0 = EST[0] - half + a * CFG.tile_m, ty0 = EST[1] - half + b * CFG.tile_m; let tot = 0, done = 0;
    for (let y = ty0 + F.res / 2; y < ty0 + CFG.tile_m; y += F.res) for (let x = tx0 + F.res / 2; x < tx0 + CFG.tile_m; x += F.res) {
      const k = F.idx(x, y); if (k < 0 || !F.free[k]) continue; tot++; if (F.seenAt[k] <= t) done++; }
    if (tot) out.push({ x0: tx0, y0: ty0, x1: tx0 + CFG.tile_m, y1: ty0 + CFG.tile_m, frac: done / tot, tot });
  }
  return out;
}
function useful(F, half, t) {                 // unseen free squares in tiles not done yet
  const u = new Uint8Array(F.w * F.h); let m2 = 0;
  for (const T of tiles(F, half, t)) if (T.frac < CFG.fill)
    for (let y = T.y0 + F.res / 2; y < T.y1; y += F.res) for (let x = T.x0 + F.res / 2; x < T.x1; x += F.res) {
      const k = F.idx(x, y); if (k >= 0 && F.free[k] && F.seenAt[k] > t) { u[k] = 1; m2 += F.res * F.res; } }
  return { u, m2 };
}
const clearLine = (ax, ay, bx, by, c) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.05);
  for (let i = 0; i <= n; i++) if (wallDist(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) < c) return false; return true; };

// walking routes between views: shortest path on a 5 cm grid, kept 0.25 m from walls, then straightened
const PG = (() => { const r = 0.05, x0 = ARENA.x0 - 0.25, y0 = ARENA.y0 - 0.25, w = Math.ceil((Math.max(ARENA.x1 - ARENA.x0, ARENA.y1 - ARENA.y0) + 0.5) / r);   // the whole arena (square, so one width)
  const ok = new Uint8Array(w * w); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const x = x0 + (i + .5) * r, y = y0 + (j + .5) * r; ok[j * w + i] = inArena(x, y) && wallDist(x, y) >= 0.25 ? 1 : 0; }
  return { r, x0, y0, w, ok }; })();
let AVOID = null;                                   // a reported person: the robot keeps clear of them ([x, y, r])
const avoidOk = (x, y) => !AVOID || Math.hypot(x - AVOID[0], y - AVOID[1]) >= AVOID[2];
const pgIdx = (x, y) => { const i = Math.floor((x - PG.x0) / PG.r), j = Math.floor((y - PG.y0) / PG.r); return i < 0 || j < 0 || i >= PG.w || j >= PG.w ? -1 : j * PG.w + i; };
export function dijkstra(x, y) {                     // -> {dist, prev} from (x, y)
  const N = PG.w * PG.w, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), s = pgIdx(x, y);
  if (s < 0) return { dist, prev }; dist[s] = 0; const heap = [[0, s]];
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  const pushH = e => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
    if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) { const [d, k] = pop(); if (d > dist[k]) continue; const i = k % PG.w, j = (k / PG.w) | 0;
    for (const [di, dj, c] of NB) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= PG.w || b >= PG.w) continue; const q = b * PG.w + a;
      if (!PG.ok[q] && k !== s) continue; if (!PG.ok[q] || !avoidOk(PG.x0 + (a + .5) * PG.r, PG.y0 + (b + .5) * PG.r)) continue; const nd = d + c * PG.r; if (nd < dist[q]) { dist[q] = nd; prev[q] = k; pushH([nd, q]); } } }
  return { dist, prev };
}
const clearAvoid = ([ax, ay], [bx, by]) => { if (!AVOID) return true; const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.05);
  for (let i = 0; i <= n; i++) if (!avoidOk(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false; return true; };
// a goal the walking grid cannot hold (an estimate right at a wall): the nearest walkable cell on the same side of the wall
export function snap(x, y) { const k0 = pgIdx(x, y); if (k0 >= 0 && PG.ok[k0]) return [x, y]; let best = null, bd = Infinity;
  for (let j = 0; j < PG.w; j++) for (let i = 0; i < PG.w; i++) { if (!PG.ok[j * PG.w + i]) continue; const cx = PG.x0 + (i + .5) * PG.r, cy = PG.y0 + (j + .5) * PG.r, d = Math.hypot(cx - x, cy - y);
    if (d < bd && d < 1.5 && clearLine(x, y, cx, cy, 0.03)) { bd = d; best = [cx, cy]; } }
  return best || [x, y]; }
export function walkPath(D, sx, sy, tx, ty) {        // grid path, straightened by line of sight
  let k = pgIdx(tx, ty); const raw = [[tx, ty]];
  while (k >= 0 && D.prev[k] >= 0) { k = D.prev[k]; raw.push([PG.x0 + (k % PG.w + .5) * PG.r, PG.y0 + (((k / PG.w) | 0) + .5) * PG.r]); }
  raw.push([sx, sy]); raw.reverse(); const out = [raw[0]]; let a = 0;
  while (a < raw.length - 1) { let b = raw.length - 1; while (b > a + 1 && !(clearLine(raw[a][0], raw[a][1], raw[b][0], raw[b][1], 0.24) && clearAvoid(raw[a], raw[b]))) b--; out.push(raw[b]); a = b; }
  return out;
}

// next best view (nbv.py views()): every position on the grid in the square + 1 m, 16 headings each
export function views(F, half, rx, ry, t, dropped = []) {
  const { u, m2 } = useful(F, half, t); if (m2 < CFG.min_gain) return { m2, list: [] };
  const D = dijkstra(rx, ry);
  const P = [], g = CFG.grid_m;
  for (let y = EST[1] - half - 1; y <= EST[1] + half + 1 + 1e-9; y += g) for (let x = EST[0] - half - 1; x <= EST[0] + half + 1 + 1e-9; x += g) {
    if (!inArena(x, y) || wallDist(x, y) < CFG.clear_m) continue;
    if (Math.hypot(x - rx, y - ry) < CFG.min_move) continue;
    { const k = pgIdx(x, y); if (k < 0 || !isFinite(D.dist[k])) continue; }   // reachable on the walking grid
    if (dropped.some(([dx, dy]) => Math.hypot(x - dx, y - dy) < CFG.min_move)) continue;
    P.push([x, y]); }
  P.push([rx, ry]);                                                     // or turn on the spot
  const half_a = CFG.nbv_half_deg * Math.PI / 180, list = [];
  for (const [x, y] of P) {
    const rays = rayCells(F, x, y, CFG.explore_m).map(c => c.filter(k => u[k]));
    for (let k = 0; k < CFG.headings; k++) { const h = wrap(k * 2 * Math.PI / CFG.headings), set = new Set();
      rays.forEach((cells, a) => { if (Math.abs(wrap(ANG[a] - h)) <= half_a + 1e-9) for (const c of cells) set.add(c); });
      const gain = set.size * F.res * F.res, travel = Math.hypot(x - rx, y - ry);
      if (gain >= CFG.min_gain) list.push({ score: gain - CFG.travel_w * travel, gain, travel, x, y, h }); }
  }
  list.sort((a, b) => b.score - a.score);
  return { m2, list, D };
}

export const BODY = [-0.6, -0.3, 0, 0.3, 0.6];  // points along the lying body (m from its centre, along PERSON_YAW)
function sees(x, y, h, Pp = P_, Yy = Y_) {     // the camera sees the person: a good part of the body inside the drawn view, nothing in between
  return BODY.filter(o => { const px = Pp[0] + o * Math.cos(Yy), py = Pp[1] + o * Math.sin(Yy), dx = px - x, dy = py - y;
    return Math.hypot(dx, dy) <= CFG.explore_m && Math.abs(wrap(Math.atan2(dy, dx) - h)) <= CFG.cam_half_deg * Math.PI / 180 && clearLine(x, y, px, py, 0.03); }).length >= 2;   // slide: inside the drawn view (1.2 m, ±40°), 2+ body points
}

// ---------------------------------------------------------------- the whole run, as a timeline
export function simulate(person = PERSON, yaw = PERSON_YAW, est = EST) {
  EST = est;
  P_ = person; Y_ = yaw; const PERSON_ = person;
  const F = makeField(), K = [], marks = {};     // K: {t, x, y, h, mode}
  let t = 0, x, y, h, found = null; const DT = 0.1;
  const FIRST = new Set(['drive0', 'turn0', 'lock0', 'close0', 'sit0', 'next', 'close']);
  const push = mode => { K.push({ t, x, y, h, mode }); if (!found && !FIRST.has(mode) && sees(x, y, h)) found = { t, x, y, h }; markSeen(F, x, y, h, t); };
  const dense = way => { const pts = []; for (let q = 1; q < way.length; q++) { const [ax, ay] = way[q - 1], [bx, by] = way[q], d = Math.hypot(bx - ax, by - ay);
    for (let s = 0.05; s < d; s += 0.05) pts.push([ax + (bx - ax) * s / d, ay + (by - ay) * s / d]); pts.push([bx, by]); } return pts; };
  const follow = (pts, mode, stop) => { let k = -1; while (k < pts.length - 1 && !stop()) { const j = Math.min(pts.length - 1, k + 4); h = wrap(h + wrap(Math.atan2(pts[j][1] - y, pts[j][0] - x) - h) * 0.35);
      let left = CFG.full_mps * DT; while (left > 0 && k < pts.length - 1) { const [nx, ny] = pts[k + 1], d = Math.hypot(nx - x, ny - y);
        if (d <= left) { x = nx; y = ny; k++; left -= d; } else { x += (nx - x) * left / d; y += (ny - y) * left / d; left = 0; } }
      t += DT; push(mode); } };
  const turnTo = (hw, mode, rate) => { while (Math.abs(wrap(hw - h)) > 0.02) { h = wrap(h + Math.sign(wrap(hw - h)) * Math.min(Math.abs(wrap(hw - h)), rate * DT)); t += DT; push(mode); } };
  // 0) estimate 1, the ideal case: on the way, the camera sees the person (1.8 m); it stops there
  const R = route(0.05), path0 = [];
  for (const q of R) { path0.push(q); if (Math.hypot(EST0[0] - q[0], EST0[1] - q[1]) <= CFG.arrive_m) break; }
  [x, y] = path0[0]; h = 0;
  const sees0 = () => sees(x, y, h, PERSON0, PERSON0_YAW);
  follow(path0, 'drive0', () => sees0() || Math.hypot(EST0[0] - x, EST0[1] - y) <= CFG.arrive_m);
  marks.arrive0 = t;
  if (!sees0()) turnTo(Math.atan2(EST0[1] - y, EST0[0] - x), 'turn0', CFG.full_turn);
  marks.found0 = t; marks.seen0Pose = [x, y, h]; marks.seen0Dist = Math.hypot(PERSON0[0] - x, PERSON0[1] - y);
  for (let s = 0; s < CFG.lock_s; s += DT) { t += DT; push('lock0'); }
  { const pts = dense(walkPath(dijkstra(x, y), x, y, PERSON0[0], PERSON0[1])); turnTo(Math.atan2(pts[Math.min(3, pts.length - 1)][1] - y, pts[Math.min(3, pts.length - 1)][0] - x), 'close0', CFG.full_turn);
    follow(pts, 'close0', () => Math.hypot(PERSON0[0] - x, PERSON0[1] - y) <= CFG.report_m); }
  marks.sit0 = t; marks.sit0Dist = Math.hypot(PERSON0[0] - x, PERSON0[1] - y);
  for (let s = 0; s < 1.2 + CFG.sit_s; s += DT) { t += DT; push('sit0'); }
  marks.leave0 = t;
  // 1) estimate 2: full speed until within 1 m
  AVOID = [PERSON0[0], PERSON0[1], 0.7];               // drive round the person just reported
  const E = snap(...EST), way1 = walkPath(dijkstra(x, y), x, y, E[0], E[1]); AVOID = null; way1.push([EST[0], EST[1]]); const pts1 = dense(way1), path = path0.concat(pts1);   // out of the room and across, its last bit straight at the estimate
  follow(pts1, 'drive', () => Math.hypot(EST[0] - x, EST[1] - y) <= CFG.arrive_m);
  marks.arrive = t; marks.arrivePose = [x, y, h];
  // 2) search: next best view, small square then large, until the camera confirms the person
  const picks = [], dropped = []; let pass = 0;
  for (let n = 0; n < 30 && !found; n++) {
    let V = views(F, CFG.halves[pass], x, y, t, dropped);
    if (!V.list.length) { if (pass === 0) { pass = 1; marks.grow = t; n--; continue; } break; }
    const best = V.list[0]; picks.push({ t, x, y, h, pass, best, top: V.list.slice(0, 40), m2: V.m2 });
    // walk the route (facing the way it walks), then turn to the view's heading
    const way = Math.hypot(best.x - x, best.y - y) > 1e-6 ? walkPath(V.D, x, y, best.x, best.y) : [[x, y]];
    picks[picks.length - 1].way = way;
    for (let q = 1; q < way.length && !found; q++) { const [bx, by] = way[q], d = Math.hypot(bx - x, by - y); if (d < 1e-6) continue;
      const hw = Math.atan2(by - y, bx - x);
      while (Math.abs(wrap(hw - h)) > 0.02 && !found) { h = wrap(h + Math.sign(wrap(hw - h)) * Math.min(Math.abs(wrap(hw - h)), CFG.turn_radps * DT)); t += DT; push('turn'); }
      const x0 = x, y0 = y; for (let s = 0; s < d && !found;) { s = Math.min(d, s + CFG.search_mps * DT); x = x0 + (bx - x0) * s / d; y = y0 + (by - y0) * s / d; t += DT; push('walk'); } }
    while (Math.abs(wrap(best.h - h)) > 0.02 && !found) { h = wrap(h + Math.sign(wrap(best.h - h)) * Math.min(Math.abs(wrap(best.h - h)), CFG.turn_radps * DT)); t += DT; push('turn'); }
    for (let s = 0; s < CFG.pause_s && !found; s += DT) { t += DT; push('look'); }
  }
  marks.found = found ? found.t : t;
  // 3) close in: hold 2 s and lock, turn and drive straight at the person, sit within 0.9 m
  for (let s = 0; s < CFG.lock_s; s += DT) { t += DT; push('lock'); }
  { const way = walkPath(dijkstra(x, y), x, y, PERSON_[0], PERSON_[1]), pts = [];         // Nav2's route to the locked position
    for (let q = 1; q < way.length; q++) { const [ax, ay] = way[q - 1], [bx, by] = way[q], d = Math.hypot(bx - ax, by - ay);
      for (let s = 0.05; s < d; s += 0.05) pts.push([ax + (bx - ax) * s / d, ay + (by - ay) * s / d]); pts.push([bx, by]); }
    const hp = Math.atan2(pts[Math.min(3, pts.length - 1)][1] - y, pts[Math.min(3, pts.length - 1)][0] - x);
    while (Math.abs(wrap(hp - h)) > 0.02) { h = wrap(h + Math.sign(wrap(hp - h)) * Math.min(Math.abs(wrap(hp - h)), CFG.full_turn * DT)); t += DT; push('close'); }
    let k = -1; while (k < pts.length - 1 && Math.hypot(PERSON_[0] - x, PERSON_[1] - y) > CFG.report_m) {   // inside 0.9 m: sit
      const j = Math.min(pts.length - 1, k + 4); h = wrap(h + wrap(Math.atan2(pts[j][1] - y, pts[j][0] - x) - h) * 0.35);
      let left = CFG.full_mps * DT; while (left > 0 && k < pts.length - 1) { const [nx, ny] = pts[k + 1], d = Math.hypot(nx - x, ny - y);
        if (d <= left) { x = nx; y = ny; k++; left -= d; } else { x += (nx - x) * left / d; y += (ny - y) * left / d; left = 0; } }
      t += DT; push('close'); } }
  marks.sit = t; marks.sitDist = Math.hypot(PERSON_[0] - x, PERSON_[1] - y);
  for (let s = 0; s < 1.2 + CFG.sit_s + 1.5; s += DT) { t += DT; push('sit'); }
  marks.home = t;
  // 4) the list is done: back to the start, full speed (return_home)
  { AVOID = [PERSON_[0], PERSON_[1], 0.7]; const pts = dense(walkPath(dijkstra(x, y), x, y, GO2_START[0], GO2_START[1])); AVOID = null;
    follow(pts, 'next', () => false); }
  marks.end = t;
  const S0 = snap(...EST0), S1 = snap(...EST);       // estimate 2 sits right at a wall: plan to the walkable floor next to it
  const DS = dijkstra(...START), d0 = DS.dist[pgIdx(...S0)], d1 = DS.dist[pgIdx(...S1)];
  const leg1 = walkPath(dijkstra(...S0), S0[0], S0[1], S1[0], S1[1]);
  return { K, F, picks, marks, path, path0, found, leg1, order: { d0, d1 } };
}

export function at(K, t) {                     // pose at time t (linear between samples)
  if (t <= K[0].t) return K[0]; if (t >= K[K.length - 1].t) return K[K.length - 1];
  let lo = 0, hi = K.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (K[m].t <= t) lo = m; else hi = m; }
  const a = K[lo], b = K[hi], f = (t - a.t) / (b.t - a.t);
  return { t, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, h: a.h + wrap(b.h - a.h) * f, mode: a.mode };
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('sim.js')) {
  const t0 = Date.now(), S = simulate();
  console.log('ms', Date.now() - t0, 'marks', JSON.stringify(S.marks));
  for (const p of S.picks) console.log(`t ${p.t.toFixed(1)} from (${p.x.toFixed(2)}, ${p.y.toFixed(2)}) -> (${p.best.x.toFixed(2)}, ${p.best.y.toFixed(2)}) h ${(p.best.h * 180 / Math.PI).toFixed(0)} gain ${p.best.gain.toFixed(2)} score ${p.best.score.toFixed(2)} pass ${p.pass} useful ${p.m2.toFixed(2)}`);
  console.log('found', S.found, 'order', JSON.stringify(S.order));
}
