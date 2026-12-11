import { ROUTE } from '../arena.js';

const CELL = .05;

function distances(path) {
  const length = [0];
  for (let i = 1; i < path.length; i++) {
    length.push(length[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  return length;
}

export function plannerPaths(smoothedRoute) {
  // Trace the deck's existing example on an eight-connected grid. Keep its
  // smoothed route so the next slide can continue along the same path.
  const cells = ROUTE.map(point => point.map(value => Math.floor(value / CELL)));
  const raw = [smoothedRoute[0]];
  for (let i = 1; i < cells.length; i++) {
    let [x, y] = cells[i - 1];
    const [goalX, goalY] = cells[i];
    const dx = Math.abs(goalX - x), dy = -Math.abs(goalY - y);
    let error = dx + dy;
    while (x !== goalX || y !== goalY) {
      const twice = 2 * error;
      if (twice >= dy) { error += dy; x += Math.sign(goalX - x); }
      if (twice <= dx) { error += dx; y += Math.sign(goalY - y); }
      raw.push([(x + .5) * CELL, (y + .5) * CELL]);
    }
  }
  raw[raw.length - 1] = smoothedRoute.at(-1);

  const rawDistances = distances(raw), smoothDistances = distances(smoothedRoute);
  let segment = 1;
  const smooth = rawDistances.map(length => {
    const target = length / rawDistances.at(-1) * smoothDistances.at(-1);
    while (segment < smoothedRoute.length - 1 && smoothDistances[segment] < target) segment++;
    const previous = smoothDistances[segment - 1];
    const mix = Math.min(1, (target - previous) / (smoothDistances[segment] - previous));
    const a = smoothedRoute[segment - 1], b = smoothedRoute[segment];
    return a.map((value, axis) => value + (b[axis] - value) * mix);
  });
  const firstVisible = rawDistances.findIndex(length => length >= .35);
  return { raw, smooth, firstVisible };
}

export function morphPath({ raw, smooth }, mix) {
  if (mix === 0) return raw;
  if (mix === 1) return smooth;
  return raw.map(([x, y], index) => [
    x + (smooth[index][0] - x) * mix,
    y + (smooth[index][1] - y) * mix,
  ]);
}

export function routePose(points, end, progress) {
  const position = progress * end;
  const i = Math.floor(position), mix = position - i;
  const a = points[i], b = points[Math.min(i + 1, points.length - 1)];
  const before = points[Math.max(0, i - 3)], after = points[Math.min(i + 3, points.length - 1)];
  const heading = Math.atan2(after[1] - before[1], after[0] - before[0]) * Math.min(1, 16 * progress);
  return [a[0] + (b[0] - a[0]) * mix, a[1] + (b[1] - a[1]) * mix, heading];
}
