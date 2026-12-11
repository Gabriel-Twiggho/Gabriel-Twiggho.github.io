// The mission + search slide's arena: the real practice map 4 (../map4.js), in the start-sheet frame
// (origin = ArUco ID 0, metres, x east, y north). Same names the slide used to take from ../arena.js.
import { WALLS, ARENA, START, GO2_START, VICTIMS, EST_R, OBJECTS } from '../map4.js';
export { WALLS, ARENA, START, GO2_START, VICTIMS, EST_R, OBJECTS };
// things the robot cannot drive or see through (not the cloths: the person is under those), and their outline as segments
export const OBSTACLES = OBJECTS.filter(o => o.kind === 'object');
export const OBSTACLE_SEGS = OBSTACLES.flatMap(o => o.poly.map((p, i) => [...p, ...o.poly[(i + 1) % o.poly.length]]));
export const inObstacle = (x, y) => OBSTACLES.some(({ poly }) => { let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; });

// the robot's drive from the START box to the first estimate: north along the west wall, through the opening of the
// small north-west room (between the outer wall x = -0.55 and the wall end at x = 0.4, y = 1.6), then east to the estimate
export const ROUTE = [GO2_START, [0.12, 0.8], [-0.08, 1.25], [-0.08, 1.8], [0.3, 2.1], VICTIMS[0].est];

// the route, smoothed and sampled every `step` metres (same contract as ../arena.js route())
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
