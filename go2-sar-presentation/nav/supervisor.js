const turnArc = Array.from({ length: 17 }, (_, index) => {
  const angle = Math.PI * index / 48;
  return [.31 + .94 * Math.sin(angle), .92 - .94 * (1 - Math.cos(angle))];
});

// Diagram coordinates are metres to the right and forward of the Go2.
export const WALL_OFFSET = -.62;
export const WALL_LENGTH = 2.12;
export const LOCAL_WINDOW = 5;
export const DEMO_CLEAR_SIZE = 1.5;
export const RECOVERY_MOVES = [
  { name: 'Shift from wall', limit: '12 cm max', arrow: [[.26, .15], [1.15, .15]], label: [1.26, .15], side: true },
  { name: 'Creep forward', limit: '30 cm max', arrow: [[0, .42], [0, 1.46]], label: [0, 1.57], above: true },
  { name: 'Turn to path', limit: '60° max', arrow: turnArc, label: [1.26, .75], side: true },
  { name: 'Create turning room', limit: '12 cm max', arrow: [[.26, -.36], [1.15, -.36]], label: [1.26, -.36], side: true },
  { name: 'Reverse', limit: '40 cm max', arrow: [[0, -.42], [0, -1.46]], label: [0, -1.57] },
];

export function fromRobot([x, y, heading], right, forward) {
  const sin = Math.sin(heading), cos = Math.cos(heading);
  return [x + right * sin + forward * cos, y - right * cos + forward * sin];
}
