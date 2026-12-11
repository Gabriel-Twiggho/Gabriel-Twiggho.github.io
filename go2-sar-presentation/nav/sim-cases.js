// Geometry and pose markers traced from the four maps in the MPPI micro pack.
// Coordinates are in source-image pixels. The orange routes are illustrative.
export const SIM_CASES = [
  {
    title: '45 cm doorway turn', detail: 'Turn into a 70 cm hallway',
    bounds: [594, 207, 1326, 939, 37], pixelsPerMetre: 148,
    obstacles: [[1180, 244, 1289, 902], [1041, 244, 1077, 573], [1041, 639, 1180, 902]],
    start: [853, 606, 0], goal: [1132, 350, Math.PI / 2],
    route: [[853, 606], [1015, 606], [1084, 606], [1118, 587], [1132, 541], [1132, 350]],
  },
  {
    title: 'Narrow shortcut', detail: '55 cm gap or 1.20 m detour',
    bounds: [344, 207, 1576, 939, 36], pixelsPerMetre: 146,
    obstacles: [[924, 243, 967, 374], [924, 548, 967, 678], [924, 758, 967, 903]],
    start: [637, 717, 0], goal: [1253, 717, 0],
    route: [[637, 717], [1253, 717]],
  },
  {
    title: 'U-shaped dead end', detail: 'Move away from the goal first',
    bounds: [511, 207, 1409, 939, 33], pixelsPerMetre: 136,
    obstacles: [[777, 440, 810, 726], [1110, 440, 1143, 726], [810, 693, 1110, 726]],
    start: [960, 616, -Math.PI / 2], goal: [960, 815, 0],
    route: [[960, 616], [953, 411], [877, 369], [744, 370], [697, 430], [694, 749], [752, 815], [960, 815]],
  },
  {
    title: 'S-bend', detail: 'Clear two alternating corners',
    bounds: [194, 207, 1726, 939, 43], pixelsPerMetre: 170,
    obstacles: [[603, 462, 764, 896], [1071, 250, 1232, 522]],
    start: [385, 679, 0], goal: [1525, 458, 0],
    route: [[385, 679], [502, 627], [531, 423], [597, 368], [816, 368], [882, 440],
      [896, 603], [969, 652], [1245, 650], [1338, 588], [1419, 479], [1525, 458]],
  },
];

// The remaining five plans from sar_phase2_mppi_maps, without pose markers or routes.
const doorway = (title, gapTop) => ({
  title, bounds: SIM_CASES[0].bounds, pixelsPerMetre: SIM_CASES[0].pixelsPerMetre,
  obstacles: [[1180, 244, 1289, 902], [1041, 244, 1077, gapTop], [1041, 639, 1180, 902]],
});
export const SIM_PREVIEWS = [
  doorway('55 cm doorway turn', 558),
  doorway('70 cm doorway turn', 536),
  {
    title: 'Sudden blockage', bounds: [344, 207, 1576, 939, 36], pixelsPerMetre: 146,
    obstacles: [[924, 243, 967, 345], [924, 555, 967, 649], [924, 794, 967, 903]],
    blocker: [887, 652, 1004, 791],
  },
  {
    title: 'Two equal routes', bounds: [344, 207, 1576, 939, 36], pixelsPerMetre: 146,
    obstacles: [[786, 432, 1134, 714]],
  },
  {
    title: 'Straight speed corridor', bounds: [75, 307, 1845, 838, 44], pixelsPerMetre: 177, obstacles: [],
  },
];

export function caseWalls({ bounds: [left, top, right, bottom, edge], obstacles }) {
  return [[left, top, right, top + edge], [left, bottom - edge, right, bottom],
    [left, top + edge, left + edge, bottom - edge], [right - edge, top + edge, right, bottom - edge],
    ...obstacles];
}
