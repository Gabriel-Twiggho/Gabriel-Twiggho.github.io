// The real Phase 2 practice arena, as seen in the example flyover footage. Used by the drone slide only.
// Frame: the start sheet's (origin = centre of ArUco ID 0, +X to ID 1, +Y to ID 2, +Z up, metres).
// Walls: the hand-traced, site-confirmed reference our drone map was tuned against (the red lines in
// drone_map_test/drone_map_preview.png), given there in the map frame = the robot's start pose, which is
// (0.25, 0.375) on the sheet.
const O = [0.25, 0.375];
const REF = [   // map frame, metres
  [-0.5, -1.94, 4.2, -1.94], [4.2, -1.94, 4.2, 0.708], [4.2, 0.708, -0.5, 0.708], [-0.5, 0.708, -0.5, -1.94],   // outer box, 4.7 x 2.65 m
  [2.3, -1.94, 2.3, 0.025],      // the long inner wall
  [1.35, -0.925, 2.3, -0.925],   // stub into the west room
  [3.4, -0.075, 4.2, -0.075],    // stub in the east room
];
export const WALLS = REF.map(([a, b, c, d]) => [a + O[0], b + O[1], c + O[0], d + O[1]]);
export const WALL_H = 0.6;                                   // white panels, about 0.6 m
export const ARENA = { x0: -0.25, x1: 4.45, y0: -1.565, y1: 1.083 };
export const START = [0, 0];                                 // ArUco ID 0
export const GO2_START = [O[0], O[1]];                       // the mat's START box, facing +X
export const MAT_X = [-0.168, 0.673], MAT_Y = [-0.218, 0.971];   // the A0 sheet around the origin (m), measured from the flyover video
// No people were in the practice footage: this person is placed to show how the method works.
export const VICT = [3.45, -1.2], VICT_YAW = 0;
export const EST_R = 0.5;
// Our real drone map from the practice flyovers (comp-final/competition/drone_map.{yaml,pgm}): origin [-1.5, -3.0] in the map frame, 130 x 90 cells of 5 cm.
export const DRONE_MAP = { src: 'real/drone_map.png', origin: [-1.5 + O[0], -3.0 + O[1]], w: 6.5, h: 4.5 };
export const MAP_FROM_SHEET = ([x, y]) => [x - O[0], y - O[1]];
