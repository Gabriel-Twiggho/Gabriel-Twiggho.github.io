// Practice map 4: the real arena from the practice-map4 flyover, as recovered by our flyover pipeline
// (comp-final/flyover_comp, results/practice-map4). Used by the drone slide and the mission + search slide.
// Frame: the start sheet's (origin = centre of ArUco ID 0, +X to ID 1, +Y to ID 2, +Z up, metres).
// The robot's own frame (drone_map.yaml, victim_location_estimates.csv for the dog) is this shifted by O.
export const O = [0.25, 0.375];                               // the mat's START box = the robot's (0, 0), facing +X
// Walls: centre lines traced from our own semantic map of this flight and straightened (the map itself is rough:
// see results/practice-map4/map_with_victims.png). Inside about 8.2 x 3.95 m.
export const WALLS = [   // x0, y0, x1, y1
  [-0.55, -0.75, 8.0, -0.75], [8.0, -0.75, 8.0, 3.45], [8.0, 3.45, -0.55, 3.45], [-0.55, 3.45, -0.55, -0.75],   // outer walls
  [1.35, 3.45, 1.35, 1.6], [0.4, 1.6, 1.35, 1.6],              // the small north-west room (person 1 lies in it); open on its west side
  [2.2, -0.75, 2.2, 0.25],                                     // stub from the south wall
  [3.2, 3.45, 3.2, 2.5], [3.2, 2.5, 4.0, 2.5],                 // the nook in the middle, closed to the north wall
  [4.0, 2.5, 4.0, 0.7],                                        // ... and its east side runs on down to the long wall
  [4.0, 0.7, 6.75, 0.7],                                       // the long inner wall (person 2's hand hangs over it)
  [6.2, 2.45, 6.2, 0.7],                                       // panel in the east room, joined to the long wall
];
export const WALL_H = 0.6;                                     // white panels, about 0.6 m
export const ARENA = { x0: -0.55, x1: 8.0, y0: -0.75, y1: 3.45 };
export const START = [0, 0];                                   // ArUco ID 0
export const GO2_START = [O[0], O[1]];
export const MAT_X = [-0.168, 0.673], MAT_Y = [-0.218, 0.971]; // the A0 sheet around the origin (m)
// The two mannequins in this flight. EST: what our pipeline wrote to victim_location_estimates.csv (sheet frame).
// BODY: about where each body lies, read off the stitched view (they are mostly under black cloth).
export const VICTIMS = [
  { est: [0.884, 2.115], body: [0.80, 2.75], yaw: Math.PI / 2, note: 'bare leg showing from under a cloth' },
  { est: [4.589, 0.658], body: [4.95, 1.75], yaw: -Math.PI / 2 - 0.35, note: 'hands showing; one hangs over the wall' },
];
export const EST_R = 0.5;
// Things on the floor, outlined from the "other" class of our semantic map of this flight (sheet frame, metres).
// kind 'cloth': a black cloth with a mannequin under it (not an obstacle to plan around: it is the person).
// The vacuum and person 2's cloth came out as one region in the map and were split by hand at the wall x = 4.0.
export const OBJECTS = [
  { name: 'cloth over person 1', kind: 'cloth', h: 0.22, color: '#17191d', poly: [[1.06, 3.4], [0.61, 3.31], [0.61, 2.76], [0.76, 2.39], [1.16, 2.44], [1.28, 2.61], [1.28, 3.29]] },
  { name: 'cloth over person 2', kind: 'cloth', h: 0.3, color: '#17191d', poly: [[5.11, 2.56], [4.74, 2.61], [4.51, 2.49], [4.54, 1.99], [4.39, 1.86], [4.39, 1.61], [4.15, 1.5], [4.15, 1.2], [4.31, 0.85], [4.81, 0.96], [5.46, 1.36], [5.51, 1.71]] },
  { name: 'green dummy', kind: 'object', h: 0.2, color: '#5f7d5c', poly: [[2.14, 3.04], [1.81, 2.84], [1.74, 2.64], [2.14, 2.16], [2.24, 1.64], [2.44, 1.56], [2.66, 1.81], [2.34, 2.09], [2.14, 2.76], [2.26, 3.01]] },
  { name: 'wooden table', kind: 'object', h: 0.45, color: '#c9aa5e', poly: [[3.74, 3.34], [3.56, 3.31], [3.34, 3.04], [3.59, 2.66], [3.92, 2.96]] },
  { name: 'vacuum cleaner', kind: 'object', h: 0.3, color: '#8a2f2c', poly: [[3.39, 1.56], [3.39, 1.09], [3.51, 0.81], [3.79, 0.91], [3.9, 1.2], [3.74, 1.69]] },
  { name: 'black case', kind: 'object', h: 0.25, color: '#22262c', poly: [[4.65, 0.3], [5.2, 0.3], [5.2, 0.6], [4.65, 0.6]] },
];
// Our real drone map of this flight (results/practice-map4/drone_map/drone_map.{yaml,pgm}):
// origin [-1.75, -2.475] in the robot's frame, 206 x 134 cells of 5 cm.
export const DRONE_MAP = { origin: [-1.75 + O[0], -2.475 + O[1]], w: 10.3, h: 6.7 };
export const MAP_FROM_SHEET = ([x, y]) => [x - O[0], y - O[1]];
