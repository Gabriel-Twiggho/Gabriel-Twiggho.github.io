// One arena for the whole deck (3D mission, drone slide, the robot's top-view walk), so every map matches.
// Maze style, laid out like our lab: a long hall, side rooms, a pillar wall, a door into the person's room.
// Units: metres, x right, y up; the start mat is outside the west door.

export const WALLS = [   // x0, y0, x1, y1
  [-5, -3.5, 5, -3.5], [-5, 3.5, 5, 3.5], [5, -3.5, 5, 3.5], [-5, -3.5, -5, 3.5],                       // outside walls
  [-2.5, 3.5, -2.5, -1.0], [-2.5, -2.2, -2.5, -3.5],                                                      // west hall | middle
  [-2.5, 1.2, 0.4, 1.2],                                                                                  // north room
  [1.5, 3.5, 1.5, 2.4], [1.5, 1.4, 1.5, -1.4], [1.5, -2.5, 1.5, -3.5],                                    // middle | east rooms
  [1.5, 0, 3.0, 0], [3.9, 0, 5, 0],                                                                       // NE | SE room
  [-0.5, -0.4, -0.5, -2.4],                                                                               // pillar wall
  [-4.2, 2.0, -3.2, 2.0], [3.2, 2.4, 4.4, 2.4],                                                           // short walls (furniture)
];
export const WALL_H = 0.55;
export const START = [-4.05, -0.4];                // origin = centre of ArUco ID 0 on the A0 start mat (Phase 2), inside the west hall, in arena metres
export const GO2_START = [START[0] + 0.25, START[1] + 0.375];   // the mat's START box: (250, 375) mm, facing +X
export const MAT_X = [-0.168, 0.673], MAT_Y = [-0.218, 0.971]; // the A0 sheet around the origin (m), measured from the flyover video
export const VICT = [3.6, -2.0], VICT_YAW = -Math.PI / 2;  // seated mannequin facing -Y
export const EST = [3.95, -1.45];                  // the drone's rough x, y
export const EST_R = 0.8;                          // how rough (m)
export const ROUTE = [[-3.8, -0.025], [-3.3, -0.55], [-3.4, -0.7], [-2.5, -1.6], [-1.6, -2.75], [-0.5, -2.95], [0.6, -2.45], [1.5, -1.95], [2.7, -1.95]];
export const BOUNDS = { x0: -5.6, x1: 5.6, y0: -4.2, y1: 4.2 };

// drone's mistakes, the same kinds we saw on the rehearsal drone map
const FAKE = [[-3.95, -1.35, -3.3, -2.55]];        // a wall that is not there (furniture / shadow misread)
const MISSED = [3];                                // WALLS[3]... no: index into WALLS of a wall the drone did not see
const MISSED_WALL = [3.9, 0, 5, 0];                // the NE/SE wall's east piece
const UNSEEN = [[3.2, 0.3, 4.95, 3.45]];           // a room the drone could not see into (roof)

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// grids: Uint8Array, 0 free, 1 wall, 2 unknown; row 0 = top (y1)
export function grids(res = 0.05) {
  const W = Math.round((BOUNDS.x1 - BOUNDS.x0) / res), H = Math.round((BOUNDS.y1 - BOUNDS.y0) / res), N = W * H;
  const T = new Uint8Array(N), D = new Uint8Array(N);
  const cell = (x, y) => [Math.floor((x - BOUNDS.x0) / res), Math.floor((BOUNDS.y1 - y) / res)];
  const inside = (x, y) => x > -5 && x < 5 && y > -3.5 && y < 3.5;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const x = BOUNDS.x0 + (c + .5) * res, y = BOUNDS.y1 - (r + .5) * res;
    T[r * W + c] = 0; D[r * W + c] = inside(x, y) ? 0 : 2; }
  const stamp = (G, x, y, rad, v) => { const [c0, r0] = cell(x, y), k = Math.ceil(rad / res);
    for (let dr = -k; dr <= k; dr++) for (let dc = -k; dc <= k; dc++) { const c = c0 + dc, r = r0 + dr;
      if (c >= 0 && r >= 0 && c < W && r < H && (dc * dc + dr * dr) * res * res <= rad * rad) G[r * W + c] = v; } };
  for (const [x0, y0, x1, y1] of WALLS) { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L / (res / 2));
    for (let i = 0; i <= n; i++) stamp(T, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 0.035, 1); }
  // the drone's version: thick, wobbly, one fake wall, one missed wall, one room unseen
  const R = rng(7);
  const drw = (x0, y0, x1, y1) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L / 0.04), nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
    let off = 0, rad = 0.17;
    for (let i = 0; i <= n; i++) { off += (R() - .5) * 0.035; off *= 0.93; rad += (R() - .5) * 0.03; rad = Math.min(0.26, Math.max(0.1, rad));
      if (R() < 0.04) continue;                                         // small gaps
      stamp(D, x0 + (x1 - x0) * i / n + nx * off, y0 + (y1 - y0) * i / n + ny * off, rad, 1); } };
  for (const w of WALLS) if (w.join() !== MISSED_WALL.join()) drw(...w);
  for (const f of FAKE) drw(...f);
  for (const [ax, ay, bx, by] of UNSEEN) for (let y = ay; y < by; y += res) for (let x = ax; x < bx; x += res) { const [c, r] = cell(x, y); if (c >= 0 && r >= 0 && c < W && r < H) D[r * W + c] = 2; }
  return { T, D, W, H, res, toPx: (x, y) => [(x - BOUNDS.x0) / res, (BOUNDS.y1 - y) / res] };
}

// the route, smoothed and sampled every `step` metres
export function route(step = 0.05) {
  let P = ROUTE.map(p => p.slice());
  for (let it = 0; it < 4; it++) { const Q = [P[0]];                     // Chaikin corner cutting
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; Q.push([.75 * a[0] + .25 * b[0], .75 * a[1] + .25 * b[1]], [.25 * a[0] + .75 * b[0], .25 * a[1] + .75 * b[1]]); }
    Q.push(P[P.length - 1]); P = Q; }
  const out = [P[0]]; let carry = 0;
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); let s = step - carry;
    while (s <= L) { out.push([a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L]); s += step; } carry = L - (s - step); }
  return out;
}
